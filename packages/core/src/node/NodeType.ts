export const NodeType = {
  Input: 'I',
  Hidden: 'H',
  Output: 'O',
} as const

export type NodeType = (typeof NodeType)[keyof typeof NodeType]
