# Brand (draft)

A working name and draft words. Nothing here is accepted yet: the name, the mark and the colours may change before the
maintainer accepts them. The source of the words is `brand/brand.yaml`.

- Name: extension-kit (working name).
- Tagline: The shared parts of a browser extension, done once.
- Audience: developers who build browser extensions and want the common parts without copying them between apps.
- Mission: give browser extensions small, tested, app-neutral parts for their page, theme, words and Nextcloud access.
- Vision: a browser extension needs only its own logic; everything every extension needs comes from one trusted kit.
- Values:
  - Small and app-neutral: each part does one job and knows nothing about the app that uses it.
  - Explicit inputs: a browser object, a storage area or a fetch function is an argument, never a hidden global.
  - Tested alone: each package has its own tests and stays usable without the others.
  - Accessible by default: themes are contrast-checked and words come in English and Ukrainian.
- Voice: plain and exact; say what is not covered as clearly as what is.
- Mark and colours (draft):

The logo is a generated letter mark: the letters EK on a violet rounded square, and the letter E alone at small sizes.
Nobody drew it: [brandforge](https://github.com/evocaslab/brandforge) makes it, the wordmark, the icons and the colour
tokens in [`brand/generated/`](../brand/generated/) from the `mark:` line of
[`brand/brand.yaml`](../brand/brand.yaml). After a change there, run `brandforge build .` and commit what it wrote.
This needs a brandforge that knows `mark:` (0.4.0 or a build from its main branch).
