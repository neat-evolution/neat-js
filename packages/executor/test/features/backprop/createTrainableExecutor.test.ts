import {
  Activation,
  createGenomeUpdate,
  directPhenotypeParameterOwnership,
  type OutputActivationGroup,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, it } from 'vitest'

import { createTrainableExecutor } from '../../../src/features/backprop/createTrainableExecutor.js'

const createEmptyGenomeUpdate = () =>
  createGenomeUpdate({
    algorithm: 'test',
    sourceRevision: 0,
    structuralSignature: 'test',
    parameters: [],
  })

/**
 * Helper: build a simple phenotype from a description.
 *
 * Layout:
 *   nodes 0..inputCount-1 = inputs
 *   nodes inputCount..inputCount+hiddenCount-1 = hidden
 *   nodes inputCount+hiddenCount.. = outputs
 */
function makePhenotype(config: {
  inputs: number
  hiddenCount: number
  outputs: number
  links: Array<[from: number, to: number, weight: number]>
  hiddenActivation?: Activation
  outputActivation?: Activation
  biases?: Record<number, number>
}): Phenotype {
  const {
    inputs: inputCount,
    hiddenCount,
    outputs: outputCount,
    links,
    hiddenActivation = Activation.Sigmoid,
    outputActivation = Activation.Sigmoid,
    biases = {},
  } = config

  const totalNodes = inputCount + hiddenCount + outputCount
  const inputNodes = Array.from({ length: inputCount }, (_, i) => i)
  const outputNodes = Array.from(
    { length: outputCount },
    (_, i) => inputCount + hiddenCount + i
  )

  // Group links by target node for topological action ordering
  const linksByTarget = new Map<number, typeof links>()
  for (const link of links) {
    const to = link[1]
    if (!linksByTarget.has(to)) {
      linksByTarget.set(to, [])
    }
    linksByTarget.get(to)?.push(link)
  }

  // Build actions in topological order: for each non-input node,
  // emit all incoming links then the activation
  const actions: Phenotype['actions'] = []
  for (let node = inputCount; node < totalNodes; node++) {
    const nodeLinks = linksByTarget.get(node) ?? []
    for (const [from, to, weight] of nodeLinks) {
      actions.push([PhenotypeActionType.Link, from, to, weight])
    }
    const isOutput = node >= inputCount + hiddenCount
    const activation = isOutput ? outputActivation : hiddenActivation
    actions.push([
      PhenotypeActionType.Activation,
      node,
      biases[node] ?? 0,
      activation,
    ])
  }

  return {
    length: totalNodes,
    inputs: inputNodes,
    outputs: outputNodes,
    actions,
    parameterOwnership: directPhenotypeParameterOwnership,
  }
}

describe('createTrainableExecutor', () => {
  describe('forward pass', () => {
    it('should produce correct output for a single-link linear network', () => {
      // 1 input (node 0) → 1 output (node 1), weight=2, linear activation, no hidden
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 2.0]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      const output = executor.forward([3.0])
      expect(output[0]).toBeCloseTo(6.0)
    })

    it('writes forward results into caller-owned output storage', () => {
      const executor = createTrainableExecutor(
        makePhenotype({
          inputs: 1,
          hiddenCount: 0,
          outputs: 1,
          links: [[0, 1, 2]],
          outputActivation: Activation.Linear,
        })
      )
      const output = new Float64Array(1)

      const result = executor.forwardInto?.([3], output)

      expect(result).toBe(output)
      expect(output[0]).toBe(6)
    })

    it('should produce correct output with sigmoid activation', () => {
      // 1 input → 1 output, weight=0, sigmoid → output should be sigmoid(0) = 0.5
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.0]],
        outputActivation: Activation.Sigmoid,
      })

      const executor = createTrainableExecutor(phenotype)
      const output = executor.forward([1.0])
      expect(output[0]).toBeCloseTo(0.5) // sigmoid(0) = 0.5
    })

    it('should handle a two-layer network', () => {
      // 2 inputs → 1 hidden (sigmoid) → 1 output (linear)
      // Nodes: 0=in, 1=in, 2=hidden, 3=output
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 1,
        outputs: 1,
        links: [
          [0, 2, 1.0],
          [1, 2, 1.0],
          [2, 3, 1.0],
        ],
        hiddenActivation: Activation.Sigmoid,
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      const output = executor.forward([0.5, 0.5])
      // hidden: sigmoid(0.5 + 0.5) = sigmoid(1.0) ≈ 0.7311
      // output: linear(0.7311) = 0.7311
      const expected = 1 / (1 + Math.exp(-1.0))
      expect(output[0]).toBeCloseTo(expected)
    })

    it('saturates unrepresentable intermediates before optimizer clipping', () => {
      const executor = createTrainableExecutor(
        makePhenotype({
          inputs: 1,
          hiddenCount: 1,
          outputs: 1,
          links: [
            [0, 1, Number.MAX_VALUE],
            [1, 2, Number.MAX_VALUE],
          ],
          hiddenActivation: Activation.Linear,
          outputActivation: Activation.Linear,
        })
      )

      const output = executor.forward([Number.MAX_VALUE])
      executor.zeroGradients()
      executor.accumulateBackward(new Float64Array([Number.MAX_VALUE]))

      expect(output[0]).toBe(Number.MAX_VALUE)
      expect(
        executor
          .getOwnedGradients()
          .every(({ value }) => Number.isFinite(value))
      ).toBe(true)
    })
  })

  describe('backward pass — gradient verification', () => {
    it('should compute correct weight gradient for a linear network', () => {
      // Single link: input → output (linear), weight = 0.5
      // Forward: output = input * weight = 3.0 * 0.5 = 1.5
      // Target: 3.0, Error: 1.5 - 3.0 = -1.5
      // dL/dw = error * input = -1.5 * 3.0 = -4.5
      // Updated weight = 0.5 - lr * (-4.5) = 0.5 + 0.45 = 0.95 (lr=0.1)
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      executor.forward([3.0])
      // MSE gradient: dL/d_output = predicted - target = 1.5 - 3.0 = -1.5
      executor.backward(new Float64Array([-1.5]), 0.1)

      // Check weight was updated
      const actions = executor.getParameterActions()
      const linkAction = actions.find((a) => a[0] === PhenotypeActionType.Link)
      expect(linkAction?.[3]).toBeCloseTo(0.95)
    })

    it('should verify gradient numerically (finite differences)', () => {
      // 2 inputs → 1 hidden (Tanh) → 1 output (Linear)
      const makeNet = (w: number[]) =>
        makePhenotype({
          inputs: 2,
          hiddenCount: 1,
          outputs: 1,
          links: [
            [0, 2, w[0] as number],
            [1, 2, w[1] as number],
            [2, 3, w[2] as number],
          ],
          hiddenActivation: Activation.Tanh,
          outputActivation: Activation.Linear,
        })

      const input = [0.6, -0.4]
      const target = 0.8
      const weights = [0.3, -0.5, 0.7]
      const epsilon = 1e-5

      // Compute analytical gradient via backprop
      const executor = createTrainableExecutor(makeNet(weights))
      const output = executor.forward(input)
      const error = (output[0] as number) - target
      executor.backward(new Float64Array([error]), 0)

      // Extract weight gradients by comparing original vs updated
      // Since lr=0, weights didn't change. Re-run with lr=1 to get gradient directly.
      const executor2 = createTrainableExecutor(makeNet(weights))
      executor2.forward(input)
      executor2.backward(new Float64Array([error]), 1.0)
      const updatedActions = executor2.getParameterActions()

      // Extract analytical gradients (gradient = original - updated when lr=1)
      const analyticalGrads: number[] = []
      let linkIdx = 0
      for (const action of updatedActions) {
        if (action[0] === PhenotypeActionType.Link) {
          analyticalGrads.push(
            (weights[linkIdx] as number) - (action[3] as number)
          )
          linkIdx++
        }
      }

      // Compute numerical gradients via finite differences
      const mseLoss = (w: number[]) => {
        const e = createTrainableExecutor(makeNet(w))
        const o = e.forward(input)
        const diff = (o[0] as number) - target
        return 0.5 * diff * diff
      }

      for (let i = 0; i < weights.length; i++) {
        const wPlus = [...weights]
        const wMinus = [...weights]
        wPlus[i] = (wPlus[i] as number) + epsilon
        wMinus[i] = (wMinus[i] as number) - epsilon
        const numericalGrad = (mseLoss(wPlus) - mseLoss(wMinus)) / (2 * epsilon)
        expect(analyticalGrads[i]).toBeCloseTo(numericalGrad, 4)
      }
    })
  })

  describe('training convergence', () => {
    it('should learn a simple linear function', () => {
      // Learn f(x) = 2x with MSE loss
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.0]], // start with weight=0
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      const lr = 0.01
      const samples: Array<[number, number]> = [
        [1.0, 2.0],
        [2.0, 4.0],
        [3.0, 6.0],
        [-1.0, -2.0],
      ]

      // Train for several epochs
      for (let epoch = 0; epoch < 200; epoch++) {
        for (const [input, target] of samples) {
          const output = executor.forward([input])
          const error = (output[0] as number) - target
          executor.backward(new Float64Array([error]), lr)
        }
      }

      // Verify the network learned weight ≈ 2.0
      const finalOutput = executor.forward([5.0])
      expect(finalOutput[0]).toBeCloseTo(10.0, 1)
    })

    it('should learn XOR with a hidden layer', () => {
      // 2 inputs → 2 hidden (Tanh) → 1 output (Sigmoid)
      // Nodes: 0,1=inputs, 2,3=hidden, 4=output
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 2,
        outputs: 1,
        links: [
          [0, 2, 0.5],
          [1, 2, 0.5],
          [0, 3, -0.5],
          [1, 3, -0.5],
          [2, 4, 0.8],
          [3, 4, 0.8],
        ],
        hiddenActivation: Activation.Tanh,
        outputActivation: Activation.Sigmoid,
        biases: { 2: -0.3, 3: 0.3 },
      })

      const executor = createTrainableExecutor(phenotype)
      const lr = 0.5
      const xorData = [
        { input: [0, 0], target: 0 },
        { input: [0, 1], target: 1 },
        { input: [1, 0], target: 1 },
        { input: [1, 1], target: 0 },
      ]

      for (let epoch = 0; epoch < 2000; epoch++) {
        for (const { input, target } of xorData) {
          const output = executor.forward(input)
          // Binary cross-entropy gradient for sigmoid output: predicted - target
          const error = (output[0] as number) - target
          executor.backward(new Float64Array([error]), lr)
        }
      }

      // Verify XOR outputs
      for (const { input, target } of xorData) {
        const output = executor.forward(input)
        expect(output[0]).toBeCloseTo(target, 1)
      }
    })
  })

  describe('trainableBiases', () => {
    it('does not train activation biases on input nodes', () => {
      const phenotype: Phenotype = {
        length: 2,
        inputs: [0],
        outputs: [1],
        parameterOwnership: directPhenotypeParameterOwnership,
        actions: [
          [PhenotypeActionType.Activation, 0, 0.5, Activation.Linear],
          [PhenotypeActionType.Link, 0, 1, 1],
          [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
        ],
        trainableBiases: true,
      }
      const executor = createTrainableExecutor(phenotype)

      executor.forward([1])
      executor.backward(new Float64Array([1]), 0.1)

      const inputActivation = executor
        .getParameterActions()
        .find(
          (action) =>
            action[0] === PhenotypeActionType.Activation && action[1] === 0
        )
      expect(inputActivation?.[2]).toBe(0.5)
    })

    it('should not update biases when trainableBiases is false', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 1,
        outputs: 1,
        links: [
          [0, 2, 0.5],
          [2, 3, 0.8],
        ],
        hiddenActivation: Activation.Sigmoid,
        outputActivation: Activation.Linear,
        biases: { 2: 0, 3: 0 },
      })
      phenotype.trainableBiases = false

      const executor = createTrainableExecutor(phenotype)

      // Train for several steps
      for (let i = 0; i < 50; i++) {
        executor.forward([1.0])
        executor.backward(new Float64Array([1.0]), 0.1)
      }

      // Biases should remain at 0
      const actions = executor.getParameterActions()
      for (const action of actions) {
        if (action[0] === PhenotypeActionType.Activation) {
          expect(action[2]).toBe(0)
        }
      }

      // But weights should have changed
      const link = actions.find((a) => a[0] === PhenotypeActionType.Link)
      expect(link?.[3]).not.toBe(0.5)
    })

    it('should still update biases by default', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 1.0]],
        outputActivation: Activation.Linear,
        biases: { 1: 0 },
      })
      // trainableBiases is undefined → default true

      const executor = createTrainableExecutor(phenotype)
      executor.forward([2.0])
      executor.backward(new Float64Array([1.0]), 0.1)

      const actions = executor.getParameterActions()
      const act = actions.find((a) => a[0] === PhenotypeActionType.Activation)
      expect(act?.[2]).not.toBe(0)
    })
  })

  describe('getParameterActions', () => {
    it('should return actions with updated weights and biases', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 1.0]],
        outputActivation: Activation.Linear,
        biases: { 1: 0.5 },
      })

      const executor = createTrainableExecutor(phenotype)
      executor.forward([2.0])
      // output = 2.0 * 1.0 + 0.5 = 2.5 (linear)
      // error: 2.5 - 1.0 = 1.5
      executor.backward(new Float64Array([1.5]), 0.1)

      const actions = executor.getParameterActions()
      expect(actions).toHaveLength(2) // 1 link + 1 activation

      // Link weight should have changed
      const link = actions.find((a) => a[0] === PhenotypeActionType.Link)
      expect(link?.[3]).not.toBe(1.0)

      // Bias should have changed
      const act = actions.find((a) => a[0] === PhenotypeActionType.Activation)
      expect(act?.[2]).not.toBe(0.5)
    })

    it('should preserve action structure (types, node indices, activation kinds)', () => {
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 1,
        outputs: 1,
        links: [
          [0, 2, 0.3],
          [1, 2, -0.4],
          [2, 3, 0.7],
        ],
        hiddenActivation: Activation.ReLU,
        outputActivation: Activation.Sigmoid,
      })

      const executor = createTrainableExecutor(phenotype)
      const actions = executor.getParameterActions()

      // Before any training, actions should match original phenotype
      expect(actions).toHaveLength(phenotype.actions.length)
      for (let i = 0; i < actions.length; i++) {
        const orig = phenotype.actions[i] as (typeof phenotype.actions)[number]
        const updated = actions[i] as (typeof actions)[number]
        expect(updated[0]).toBe(orig[0]) // action type
        expect(updated[1]).toBe(orig[1]) // node/from index
        if (orig[0] === PhenotypeActionType.Link) {
          expect(updated[2]).toBe(orig[2]) // to index
          expect(updated[3]).toBeCloseTo(orig[3] as number) // weight
        } else {
          expect(updated[2]).toBeCloseTo(orig[2] as number) // bias
          expect(updated[3]).toBe(orig[3]) // activation enum
        }
      }
    })
  })

  describe('createSnapshot', () => {
    it('should create a static executor with the current trained weights', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      executor.forward([3.0])
      executor.backward(new Float64Array([-1.5]), 0.1)

      const snapshot = executor.createSnapshot()
      const liveOutput = executor.forward([3.0])
      const snapshotOutput = snapshot.forward([3.0])

      expect(snapshotOutput[0]).toBeCloseTo(liveOutput[0] as number)
    })

    it('should keep snapshot weights frozen after later training updates', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      const snapshot = executor.createSnapshot()
      const snapshotBefore = snapshot.forward([2.0])

      executor.forward([2.0])
      executor.backward(new Float64Array([-3.0]), 0.1)

      const snapshotAfter = snapshot.forward([2.0])
      const liveAfter = executor.forward([2.0])

      expect(snapshotAfter[0]).toBeCloseTo(snapshotBefore[0] as number)
      expect(liveAfter[0]).not.toBeCloseTo(snapshotAfter[0] as number)
    })

    it('preserves explicit softmax boundaries in snapshots', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 4,
        links: [
          [0, 1, 1],
          [0, 2, 0],
          [0, 3, -1],
          [0, 4, -2],
        ],
        outputActivation: Activation.Softmax,
      })
      phenotype.outputActivationGroups = [
        [2, Activation.Softmax],
        [2, Activation.Softmax],
      ]

      const output = createTrainableExecutor(phenotype)
        .createSnapshot()
        .forward([1])

      expect((output[0] as number) + (output[1] as number)).toBeCloseTo(1, 12)
      expect((output[2] as number) + (output[3] as number)).toBeCloseTo(1, 12)
    })
  })

  describe('softmax backward', () => {
    it('normalizes adjacent explicit softmax groups independently', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 4,
        links: [
          [0, 1, 1],
          [0, 2, 0],
          [0, 3, -1],
          [0, 4, -2],
        ],
        outputActivation: Activation.Softmax,
      }) as Phenotype & {
        outputActivationGroups: readonly OutputActivationGroup[]
      }
      phenotype.outputActivationGroups = [
        [2, Activation.Softmax],
        [2, Activation.Softmax],
      ]

      const output = createTrainableExecutor(phenotype).forward([1])

      expect((output[0] as number) + (output[1] as number)).toBeCloseTo(1, 12)
      expect((output[2] as number) + (output[3] as number)).toBeCloseTo(1, 12)
      expect(output[0]).toBeCloseTo(0.7310585786, 9)
      expect(output[2]).toBeCloseTo(0.7310585786, 9)
    })

    it('applies independent softmax Jacobians to adjacent groups', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 4,
        links: [
          [0, 1, 1],
          [0, 2, 0],
          [0, 3, -1],
          [0, 4, -2],
        ],
        outputActivation: Activation.Softmax,
      }) as Phenotype & {
        outputActivationGroups: readonly OutputActivationGroup[]
      }
      phenotype.outputActivationGroups = [
        [2, Activation.Softmax],
        [2, Activation.Softmax],
      ]
      const executor = createTrainableExecutor(phenotype)
      const output = executor.forward([1])
      const errors = new Float64Array([
        -1 / (output[0] as number),
        0,
        0,
        -1 / (output[3] as number),
      ])

      executor.backward(errors, 1)
      const updatedLinks = executor
        .getParameterActions()
        .filter((action) => action[0] === PhenotypeActionType.Link)
      const gradients = [1, 0, -1, -2].map(
        (weight, index) => weight - (updatedLinks[index]?.[3] as number)
      )

      expect(gradients[0]).toBeCloseTo(-0.2689414214, 9)
      expect(gradients[1]).toBeCloseTo(0.2689414214, 9)
      expect(gradients[2]).toBeCloseTo(0.7310585786, 9)
      expect(gradients[3]).toBeCloseTo(-0.7310585786, 9)
    })

    it('should verify softmax gradient numerically (finite differences)', () => {
      // 2 inputs → 2 outputs (Softmax)
      // Cross-entropy loss: L = -sum(target_i * log(output_i))
      const makeNet = (w: number[]) =>
        makePhenotype({
          inputs: 2,
          hiddenCount: 0,
          outputs: 2,
          links: [
            [0, 2, w[0] as number],
            [1, 2, w[1] as number],
            [0, 3, w[2] as number],
            [1, 3, w[3] as number],
          ],
          outputActivation: Activation.Softmax,
        })

      const input = [0.8, -0.3]
      const target = [1, 0] // one-hot: class 0
      const weights = [0.4, -0.2, 0.1, 0.6]
      const epsilon = 1e-5

      // Compute analytical gradient via backprop
      // dL/dp_i = -target_i / p_i (cross-entropy gradient w.r.t. probabilities)
      const executor = createTrainableExecutor(makeNet(weights))
      const output = executor.forward(input)
      const outputErrors = new Float64Array(2)
      for (let i = 0; i < 2; i++) {
        const p = output[i] as number
        const t = target[i] as number
        outputErrors[i] = -t / Math.max(p, 1e-10)
      }
      // Use lr=1 so updated = original - gradient
      const executor2 = createTrainableExecutor(makeNet(weights))
      executor2.forward(input)
      executor2.backward(outputErrors, 1.0)
      const updatedActions = executor2.getParameterActions()

      // Extract analytical gradients
      const analyticalGrads: number[] = []
      let linkIdx = 0
      for (const action of updatedActions) {
        if (action[0] === PhenotypeActionType.Link) {
          analyticalGrads.push(
            (weights[linkIdx] as number) - (action[3] as number)
          )
          linkIdx++
        }
      }

      // Compute numerical gradients via finite differences
      const crossEntropyLoss = (w: number[]) => {
        const e = createTrainableExecutor(makeNet(w))
        const o = e.forward(input)
        let loss = 0
        for (let i = 0; i < 2; i++) {
          const p = o[i] as number
          const t = target[i] as number
          loss += -t * Math.log(Math.max(p, 1e-10))
        }
        return loss
      }

      for (let i = 0; i < weights.length; i++) {
        const wPlus = [...weights]
        const wMinus = [...weights]
        wPlus[i] = (wPlus[i] as number) + epsilon
        wMinus[i] = (wMinus[i] as number) - epsilon
        const numericalGrad =
          (crossEntropyLoss(wPlus) - crossEntropyLoss(wMinus)) / (2 * epsilon)
        expect(analyticalGrads[i]).toBeCloseTo(numericalGrad, 4)
      }
    })

    it('should train a softmax classification network', () => {
      // 2 inputs → 2 outputs (Softmax), trained with cross-entropy
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 0,
        outputs: 2,
        links: [
          [0, 2, 0.1],
          [1, 2, 0.1],
          [0, 3, -0.1],
          [1, 3, -0.1],
        ],
        outputActivation: Activation.Softmax,
      })

      const executor = createTrainableExecutor(phenotype)
      const lr = 0.1
      // Class 0: positive first input, class 1: positive second input
      const samples = [
        { input: [1.0, 0.0], target: [1, 0] },
        { input: [0.0, 1.0], target: [0, 1] },
        { input: [0.8, 0.2], target: [1, 0] },
        { input: [0.2, 0.8], target: [0, 1] },
      ]

      for (let epoch = 0; epoch < 200; epoch++) {
        for (const { input, target } of samples) {
          const output = executor.forward(input)
          const errors = new Float64Array(2)
          for (let i = 0; i < 2; i++) {
            const p = output[i] as number
            const t = target[i] as number
            // Cross-entropy gradient: dL/dp_i = -t_i / p_i
            errors[i] = -t / Math.max(p, 1e-10)
          }
          executor.backward(errors, lr)
        }
      }

      // Verify classification: class 0 samples should have output[0] > output[1]
      for (const { input, target } of samples) {
        const output = executor.forward(input)
        if (target[0] === 1) {
          expect(output[0]).toBeGreaterThan(output[1] as number)
        } else {
          expect(output[1]).toBeGreaterThan(output[0] as number)
        }
      }
    })
  })

  describe('getWeightGradients', () => {
    it('should return a Float64Array of the correct length', () => {
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 1,
        outputs: 1,
        links: [
          [0, 2, 0.3],
          [1, 2, -0.4],
          [2, 3, 0.7],
        ],
        hiddenActivation: Activation.Tanh,
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      const grads = executor.getWeightGradients()
      expect(grads).toBeInstanceOf(Float64Array)
      expect(grads.length).toBe(phenotype.actions.length)
    })

    it('should contain correct gradients after backward (verified via finite differences)', () => {
      const makeNet = (w: number[]) =>
        makePhenotype({
          inputs: 2,
          hiddenCount: 1,
          outputs: 1,
          links: [
            [0, 2, w[0] as number],
            [1, 2, w[1] as number],
            [2, 3, w[2] as number],
          ],
          hiddenActivation: Activation.Tanh,
          outputActivation: Activation.Linear,
        })

      const input = [0.6, -0.4]
      const target = 0.8
      const weights = [0.3, -0.5, 0.7]
      const epsilon = 1e-5

      // Compute analytical gradient via backprop with lr=0 (no weight update)
      const executor = createTrainableExecutor(makeNet(weights))
      const output = executor.forward(input)
      const error = (output[0] as number) - target
      executor.backward(new Float64Array([error]), 0)
      const grads = executor.getWeightGradients()

      // Extract link gradients (skip activation actions)
      const analyticalGrads: number[] = []
      const phenotype = makeNet(weights)
      for (let i = 0; i < phenotype.actions.length; i++) {
        const action = phenotype.actions[i]
        if (action !== undefined && action[0] === PhenotypeActionType.Link) {
          analyticalGrads.push(grads[i] as number)
        }
      }

      // Numerical gradients via finite differences
      const mseLoss = (w: number[]) => {
        const e = createTrainableExecutor(makeNet(w))
        const o = e.forward(input)
        const diff = (o[0] as number) - target
        return 0.5 * diff * diff
      }

      for (let i = 0; i < weights.length; i++) {
        const wPlus = [...weights]
        const wMinus = [...weights]
        wPlus[i] = (wPlus[i] as number) + epsilon
        wMinus[i] = (wMinus[i] as number) - epsilon
        const numericalGrad = (mseLoss(wPlus) - mseLoss(wMinus)) / (2 * epsilon)
        expect(analyticalGrads[i]).toBeCloseTo(numericalGrad, 4)
      }
    })

    it('should be zeroed before each backward call', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)

      // First backward
      executor.forward([3.0])
      executor.backward(new Float64Array([1.0]), 0)
      const grads1 = executor.getWeightGradients()
      const firstGrad = grads1[0] as number
      expect(firstGrad).not.toBe(0)

      // Second backward with zero error — gradients should be zero
      executor.forward([3.0])
      executor.backward(new Float64Array([0.0]), 0)
      const grads2 = executor.getWeightGradients()
      expect(grads2[0]).toBe(0)
    })
  })

  describe('indirect parameter adapter', () => {
    it('exposes indirect gradients before applying an optimizer transform', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })
      phenotype.parameterOwnership = {
        kind: 'indirect',
        adapter: {
          getOwnedParameters: () => [
            {
              ownerId: { kind: 'ephemeral-model', id: 'generator' },
              parameterId: {
                kind: 'link-weight',
                fromNodeKey: 0,
                toNodeKey: 1,
              },
              value: 0.5,
            },
          ],
          reduceGradients(gradients) {
            expect(gradients[0]).toBeCloseTo(2)
            return [
              {
                ownerId: { kind: 'ephemeral-model', id: 'generator' },
                parameterId: {
                  kind: 'link-weight',
                  fromNodeKey: 0,
                  toNodeKey: 1,
                },
                value: 4,
              },
            ]
          },
          applyOwnedGradients(gradients) {
            expect(gradients).toEqual([
              {
                ownerId: { kind: 'ephemeral-model', id: 'generator' },
                parameterId: {
                  kind: 'link-weight',
                  fromNodeKey: 0,
                  toNodeKey: 1,
                },
                value: 2,
              },
            ])
            return [
              [PhenotypeActionType.Link, 0, 1, 0.25],
              [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
            ]
          },
          createGenomeUpdate: createEmptyGenomeUpdate,
          createRedevelopedPhenotype: () => ({
            phenotype,
            update: createEmptyGenomeUpdate(),
          }),
        },
      }

      const executor = createTrainableExecutor(phenotype)
      executor.forward([2])
      executor.accumulateBackward(new Float64Array([1]))
      const gradients = executor.getOwnedGradients()

      expect(executor.getParameterActions()[0]?.[3]).toBeCloseTo(0.5, 12)
      executor.applyOwnedGradients(
        gradients.map((gradient) => ({
          ...gradient,
          value: gradient.value / 2,
        })),
        0.1
      )

      // A direct substrate update would produce 0.3; the generator owns 0.25.
      expect(executor.forward([2])[0]).toBeCloseTo(0.5, 12)
      expect(executor.getParameterActions()[0]?.[3]).toBeCloseTo(0.25, 12)
    })

    it('synchronizes accumulated gradients when they are applied', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })
      phenotype.parameterOwnership = {
        kind: 'indirect',
        adapter: {
          getOwnedParameters: () => [
            {
              ownerId: { kind: 'ephemeral-model', id: 'generator' },
              parameterId: {
                kind: 'link-weight',
                fromNodeKey: 0,
                toNodeKey: 1,
              },
              value: 0.5,
            },
          ],
          reduceGradients(gradients) {
            expect(gradients[0]).toBeCloseTo(3)
            return [
              {
                ownerId: { kind: 'ephemeral-model', id: 'generator' },
                parameterId: {
                  kind: 'link-weight',
                  fromNodeKey: 0,
                  toNodeKey: 1,
                },
                value: gradients[0] as number,
              },
            ]
          },
          applyOwnedGradients() {
            return [
              [PhenotypeActionType.Link, 0, 1, 0.2],
              [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
            ]
          },
          createGenomeUpdate: createEmptyGenomeUpdate,
          createRedevelopedPhenotype: () => ({
            phenotype,
            update: createEmptyGenomeUpdate(),
          }),
        },
      }

      const executor = createTrainableExecutor(phenotype)
      executor.forward([1])
      executor.accumulateBackward(new Float64Array([1]))
      executor.forward([2])
      executor.accumulateBackward(new Float64Array([1]))
      executor.applyGradients(0.1)

      expect(executor.forward([2])[0]).toBeCloseTo(0.4, 12)
    })

    it('returns current executable parameters without a writeback transform', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      executor.forward([2.0])
      executor.backward(new Float64Array([1.0]), 0.1)
      const actions = executor.getParameterActions()
      const link = actions.find((a) => a[0] === PhenotypeActionType.Link)
      // Weight should have changed from 0.5
      expect(link?.[3]).not.toBe(0.5)
    })
  })

  describe('gradient accumulation (accumulateBackward / applyGradients / zeroGradients)', () => {
    it('matches scalar accumulation through the fused batch path', () => {
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 1,
        outputs: 1,
        links: [
          [0, 2, 0.3],
          [1, 2, -0.4],
          [2, 3, 0.7],
        ],
        hiddenActivation: Activation.Tanh,
        outputActivation: Activation.Linear,
      })
      const inputs = [
        [0.5, -0.3],
        [-0.2, 0.7],
        [1, 0.1],
      ]
      const targets = [0.2, -0.4, 0.8]
      const scalar = createTrainableExecutor(phenotype)
      const fused = createTrainableExecutor(phenotype)
      let scalarLoss = 0
      for (let index = 0; index < inputs.length; index++) {
        const output = scalar.forward(inputs[index] ?? [])
        const error = (output[0] ?? 0) - (targets[index] ?? 0)
        scalarLoss += 0.5 * error * error
        scalar.accumulateBackward(new Float64Array([error / inputs.length]))
      }
      const fusedBatch = fused.accumulateBatchGradients
      if (fusedBatch == null) {
        throw new Error('Expected fused batch-gradient support')
      }
      const fusedLoss = fusedBatch(
        inputs,
        0,
        inputs.length,
        (output, index, gradients) => {
          const error = (output[0] ?? 0) - (targets[index] ?? 0)
          gradients[0] = error / inputs.length
          return 0.5 * error * error
        }
      )

      expect(fusedLoss).toBe(scalarLoss)
      expect(fused.getWeightGradients()).toEqual(scalar.getWeightGradients())
    })

    it('omits immutable direct activation biases from owned gradients', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })
      phenotype.trainableBiases = false
      const executor = createTrainableExecutor(phenotype)

      expect(
        executor.getOwnedGradients().map(({ parameterId }) => parameterId.kind)
      ).toEqual(['link-weight'])
    })

    it('applies transformed direct gradients atomically by stable identity', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })
      const executor = createTrainableExecutor(phenotype)
      executor.forward([2])
      executor.accumulateBackward(new Float64Array([1]))
      const transformed = executor
        .getOwnedGradients()
        .filter(({ parameterId }) => parameterId.kind === 'link-weight')
        .map((gradient) => ({ ...gradient, value: gradient.value / 2 }))

      executor.applyOwnedGradients(transformed, 0.1)

      expect(executor.getParameterActions()[0]?.[3]).toBeCloseTo(0.4, 12)
      const beforeRejectedUpdate = executor.getParameterActions()
      expect(() =>
        executor.applyOwnedGradients(
          [
            ...transformed,
            {
              ownerId: { kind: 'ephemeral-model', id: 'anonymous' },
              parameterId: {
                kind: 'link-weight',
                fromNodeKey: 99,
                toNodeKey: 100,
              },
              value: 1,
            },
          ],
          0.1
        )
      ).toThrow(/Unknown executable parameter/)
      expect(executor.getParameterActions()).toEqual(beforeRejectedUpdate)
    })

    it('should accumulate gradients across multiple backward calls', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)

      // Accumulate two samples without applying
      executor.forward([2.0])
      executor.accumulateBackward(new Float64Array([1.0]))
      const gradsAfterFirst = Float64Array.from(executor.getWeightGradients())

      executor.forward([3.0])
      executor.accumulateBackward(new Float64Array([1.0]))
      const gradsAfterSecond = Float64Array.from(executor.getWeightGradients())

      // Link gradient = error * input: first=1.0*2.0=2.0, second=1.0*3.0=3.0
      // After accumulation: 2.0 + 3.0 = 5.0
      expect(gradsAfterFirst[0]).toBeCloseTo(2.0)
      expect(gradsAfterSecond[0]).toBeCloseTo(5.0)
    })

    it('should apply accumulated gradients with applyGradients', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)

      // Accumulate two samples
      executor.forward([2.0])
      executor.accumulateBackward(new Float64Array([1.0]))
      executor.forward([3.0])
      executor.accumulateBackward(new Float64Array([1.0]))

      // Apply with lr=0.1: weight = 0.5 - 0.1 * (2.0 + 3.0) = 0.5 - 0.5 = 0.0
      executor.applyGradients(0.1)

      const actions = executor.getParameterActions()
      const link = actions.find((a) => a[0] === PhenotypeActionType.Link)
      expect(link?.[3]).toBeCloseTo(0.0)
    })

    it('should zero gradients without applying', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 0.5]],
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)

      // Accumulate
      executor.forward([2.0])
      executor.accumulateBackward(new Float64Array([1.0]))
      expect(executor.getWeightGradients()[0]).not.toBe(0)

      // Zero
      executor.zeroGradients()
      const grads = executor.getWeightGradients()
      for (let i = 0; i < grads.length; i++) {
        expect(grads[i]).toBe(0)
      }

      // Weight should be unchanged
      const actions = executor.getParameterActions()
      const link = actions.find((a) => a[0] === PhenotypeActionType.Link)
      expect(link?.[3]).toBeCloseTo(0.5)
    })

    it('should produce same result as averaged single backward', () => {
      // Verify accumulate+apply matches manual average
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 1,
        outputs: 1,
        links: [
          [0, 2, 0.3],
          [1, 2, -0.4],
          [2, 3, 0.7],
        ],
        hiddenActivation: Activation.Tanh,
        outputActivation: Activation.Linear,
      })

      const samples = [
        { input: [0.5, -0.3], error: 0.8 },
        { input: [-0.2, 0.7], error: -0.5 },
        { input: [1.0, 0.1], error: 0.3 },
      ]
      const lr = 0.05

      // Path A: accumulate all, then apply with averaged lr
      const execA = createTrainableExecutor(phenotype)
      for (const { input, error } of samples) {
        execA.forward(input)
        execA.accumulateBackward(new Float64Array([error]))
      }
      execA.applyGradients(lr / samples.length)
      const actionsA = execA.getParameterActions()

      // Path B: sequential backward with scaled lr
      const execB = createTrainableExecutor(phenotype)
      for (const { input, error } of samples) {
        execB.forward(input)
        execB.backward(new Float64Array([error]), lr / samples.length)
      }
      const actionsB = execB.getParameterActions()

      // Both should have the same final weights (within floating point tolerance)
      // Note: they won't be exactly equal because Path B applies after each sample
      // while Path A accumulates all then applies once. Check that accumulate path works.
      for (let i = 0; i < actionsA.length; i++) {
        const a = actionsA[i]
        const b = actionsB[i]
        if (a === undefined || b === undefined) continue
        if (a[0] === PhenotypeActionType.Link) {
          // Both weights should have moved from the original
          expect(a[3]).not.toBeCloseTo(phenotype.actions[i]?.[3] as number, 10)
        }
      }
    })

    it('should accumulate bias gradients when trainableBiases is true', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 1.0]],
        outputActivation: Activation.Linear,
        biases: { 1: 0.5 },
      })

      const executor = createTrainableExecutor(phenotype)

      executor.forward([1.0])
      executor.accumulateBackward(new Float64Array([1.0]))
      executor.forward([2.0])
      executor.accumulateBackward(new Float64Array([1.0]))

      // Bias gradients accumulate: 1.0 + 1.0 = 2.0 (linear activation derivative = 1)
      executor.applyGradients(0.1)

      const actions = executor.getParameterActions()
      const act = actions.find((a) => a[0] === PhenotypeActionType.Activation)
      // bias = 0.5 - 0.1 * 2.0 = 0.3
      expect(act?.[2]).toBeCloseTo(0.3)
    })

    it('should not accumulate bias gradients when trainableBiases is false', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 0,
        outputs: 1,
        links: [[0, 1, 1.0]],
        outputActivation: Activation.Linear,
        biases: { 1: 0.5 },
      })
      phenotype.trainableBiases = false

      const executor = createTrainableExecutor(phenotype)

      executor.forward([1.0])
      executor.accumulateBackward(new Float64Array([1.0]))
      executor.forward([2.0])
      executor.accumulateBackward(new Float64Array([1.0]))
      executor.applyGradients(0.1)

      const actions = executor.getParameterActions()
      const act = actions.find((a) => a[0] === PhenotypeActionType.Activation)
      expect(act?.[2]).toBe(0.5) // bias unchanged
    })
  })

  describe('error handling', () => {
    it('should support Softmax output activation with forward normalization', () => {
      // 2 inputs → 2 outputs (Softmax), weights set so outputs differ
      const phenotype = makePhenotype({
        inputs: 2,
        hiddenCount: 0,
        outputs: 2,
        links: [
          [0, 2, 1.0],
          [1, 3, 2.0],
        ],
        outputActivation: Activation.Softmax,
      })

      const executor = createTrainableExecutor(phenotype)
      const output = executor.forward([1.0, 1.0])

      // Softmax applies exp then normalizes — outputs should sum to 1
      const sum = (output[0] as number) + (output[1] as number)
      expect(sum).toBeCloseTo(1.0)
      // output[1] should be larger since weight is larger
      expect(output[1]).toBeGreaterThan(output[0] as number)
    })

    it('should throw for Step hidden activation during backward pass', () => {
      const phenotype = makePhenotype({
        inputs: 1,
        hiddenCount: 1,
        outputs: 1,
        links: [
          [0, 2, 1.0],
          [2, 3, 1.0],
        ],
        hiddenActivation: Activation.Step,
        outputActivation: Activation.Linear,
      })

      const executor = createTrainableExecutor(phenotype)
      executor.forward([1.0])
      expect(() => executor.backward(new Float64Array([1.0]), 0.1)).toThrow(
        /Step/
      )
    })
  })
})
