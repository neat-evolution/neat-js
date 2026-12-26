# Examples

Three small browser apps. They have no settings for the workers, because a bundler needs none.

| Folder            | What it shows                                                                          |
| ----------------- | -------------------------------------------------------------------------------------- |
| [`vite`](vite/)   | Evolves XOR with NEAT. Shows progress, stops, and goes on after a reload.              |
| [`astro`](astro/) | Two features on one Astro page with Solid 2. Their files have the same names, and each uses its own algorithm. |
| [`game`](game/) | Three populations train behind a page that draws. Each has its own algorithm and task, and all share the same workers. |

Open one from the root of the repo:

```sh
yarn example vite
yarn example game
yarn example astro
```

That packs the packages of this repo and installs them in a temporary folder, as an app gets them.
`yarn install` in this folder does not work without access to the published packages.

## The test

`yarn test:browser` runs them in Chromium, from a development server that starts cold and from a
production build. It checks that the networks train, that the page loads once, that the console has no
errors or warnings, and that worker files have no code of the page or its framework. Before the first
run, install the browser:

```sh
yarn playwright-core install --only-shell chromium
```

The examples are not workspaces. They have their own `yarn.lock`, without the packages of this repo.
After a change of their dependencies, run the test and commit the new `yarn.lock`.
