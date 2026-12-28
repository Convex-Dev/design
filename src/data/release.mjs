// The Convex release that the docs' install snippets and download links name.
// Docs pages write @CONVEX_RELEASE_VERSION@ in its place; see "Release version" in AGENTS.md.
export const CONVEX_RELEASE_VERSION = '0.8.21';

import { fileURLToPath } from 'node:url';

const PLACEHOLDER = /@CONVEX_RELEASE_VERSION@/g;

/** Replaces the placeholder in a docs page's source text. */
export function withRelease(text) {
  return text.replace(PLACEHOLDER, CONVEX_RELEASE_VERSION);
}

// Every string a page can show the placeholder in: text, inline code and code
// blocks (value), link URLs (url) and JSX attributes. Only JSX elements hold
// attributes as an array; directives (admonitions) hold an object of their own.
function substitute(node) {
  if (typeof node.value === 'string') node.value = withRelease(node.value);
  if (typeof node.url === 'string') node.url = withRelease(node.url);
  if (Array.isArray(node.attributes)) {
    for (const attribute of node.attributes) {
      if (typeof attribute.value === 'string') attribute.value = withRelease(attribute.value);
    }
  }
  for (const child of node.children ?? []) substitute(child);
}

/** Remark plugin that substitutes the placeholder throughout a page. */
export function remarkRelease() {
  return substitute;
}

/**
 * Docusaurus plugin that recompiles the pages when this file changes. Webpack's
 * build cache tracks the config file but not the files it imports, so without
 * it a bump would leave cached pages showing the old version.
 */
export function releaseCachePlugin() {
  return {
    name: 'convex-release-version',
    configureWebpack: () => ({
      cache: {
        type: /** @type {const} */ ('filesystem'),
        buildDependencies: { release: [fileURLToPath(import.meta.url)] },
      },
    }),
  };
}
