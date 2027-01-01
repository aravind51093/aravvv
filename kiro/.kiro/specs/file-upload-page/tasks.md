# Implementation Plan: File Upload Page

## Overview

Build one static, framework-free HTML file (`file-upload-page/index.html`) with an embedded `<style>` and a small vanilla JavaScript `<script>`. The design uses JavaScript/TypeScript, so all code and tests are JavaScript. Tests use vitest with jsdom and fast-check for Properties 2 to 4. Property 1 (layout) needs a real layout engine, so it uses Playwright.

## Tasks

- [x] 1. Create the static page with heading, file input, and styling
  - [x] 1.1 Create `file-upload-page/index.html` with markup and CSS
    - Add `<meta name="viewport" content="width=device-width, initial-scale=1">`.
    - Add an `<h1>` with the exact text "Please upload your file in the below box", colored `#0000FF` on the default white background, with `overflow-wrap: anywhere` and no `nowrap`.
    - Add a single `<input type="file" id="file-input">` with no `multiple` attribute, placed after the heading in normal document flow, with `min-height: 44px`, `max-width: 100%`, and `box-sizing: border-box`.
    - Add an empty `<p id="file-status" role="status" aria-live="polite">` next to the input.
    - Prevent horizontal overflow, for example with `body { margin: 0; padding: 16px; }`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 3.2, 3.3_

  - [ ]* 1.2 Write unit tests for static rendering (jsdom)
    - Create `file-upload-page/tests/page.test.js` with a helper that loads `index.html` into jsdom with `runScripts: "dangerously"`.
    - Check the exact heading text, the heading's inline or computed color has blue greater than red and green, and the heading precedes the input in document order.
    - Check there is exactly one empty file input with no `multiple` attribute, and that `#file-status` is empty on load.
    - Check the input is still present and usable when the heading is removed.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1_

- [x] 2. Implement the page script (selection logic and error handling)
  - [x] 2.1 Add the `<script>` block with the change handler and size check
    - Define `MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024` and `MAX_NAME_LENGTH = 255`.
    - Add a `setStatus(text)` helper so only one message is shown at a time.
    - Implement `onFileInputChange(event)`:
      - If `files.length === 0`, leave the state unchanged.
      - If `file.size >= MAX_FILE_SIZE_BYTES`, set `input.value = ""` and show "File is too large. Please choose a file smaller than 25MB.". Keep the previously displayed name and selected file.
      - Otherwise show `file.name.slice(0, 255)`, which replaces any previous name or error.
    - Attach the handler to `#file-input`.
    - Note: resetting `input.value` clears a previously valid selection in the input. Track the last valid file and name in script state, and restore the last valid file with a `DataTransfer` when possible. Otherwise keep the previous name displayed alongside the error, as the design's "retain previous state" rule requires.
    - _Requirements: 2.3, 2.4, 2.5, 2.7_

  - [x] 2.2 Add feature detection and dialog-failure handling
    - On load, if `window.File`, `window.FileList`, or the input's `files` property is missing, show "Your browser does not support file selection." and leave the heading visible.
    - Wrap handler and dialog-related interactions in `try/catch`. On an exception, show "The file dialog could not be opened. Please try again." and retain the previous state.
    - Do not use `console.error` anywhere in the script, so page load produces no console errors.
    - _Requirements: 2.2, 2.4, 2.6, 3.1, 3.4_

  - [ ]* 2.3 Write unit tests for error and edge behavior (jsdom)
    - Add tests in `file-upload-page/tests/behavior.test.js`.
    - Cancel or an empty `files` list leaves the state unchanged.
    - The unsupported-browser message appears when `window.File` is deleted before the script runs, and the heading stays visible.
    - A thrown error in the handler shows the dialog-error message and retains the prior state.
    - A file of exactly 25 * 1024 * 1024 bytes is rejected, and one byte less is accepted.
    - _Requirements: 2.4, 2.6, 2.7, 3.4_

  - [ ]* 2.4 Write property test for file name display and truncation
    - Use fast-check, at least 100 runs, with generated unicode and long file names. Simulate selection through a mock `files` list and the `change` event in jsdom.
    - **Property 2: Displayed file name matches the selected file name, truncated to 255 characters**
    - **Validates: Requirements 2.3**

  - [ ]* 2.5 Write property test for file replacement
    - Use fast-check, at least 100 runs, with pairs of valid files A and B. Select A, then B, and assert only B's truncated name is shown and exactly one file is selected.
    - **Property 3: Selecting a new file fully replaces the previous selection**
    - **Validates: Requirements 2.5**

  - [ ]* 2.6 Write property test for the 25MB size threshold
    - Use fast-check, at least 100 runs, with sizes across a wide range, biased to values around `25 * 1024 * 1024` (below, at, and above). Assert acceptance if and only if `size < 25 * 1024 * 1024`. On rejection, assert the "too large" message is shown and the prior name or empty state is retained.
    - **Property 4: A file is accepted if and only if it is under 25MB, and rejection retains prior state**
    - **Validates: Requirements 2.7**

- [x] 3. Set up test tooling
  - [x] 3.1 Add test configuration and dev dependencies
    - Add `vitest`, `jsdom`, `fast-check`, and `@playwright/test` as dev dependencies, reusing the repo's existing package setup where possible.
    - Add `file-upload-page/vitest.config.js` with `environment: "node"` and `include: ["tests/**/*.test.js"]`. Exclude the Playwright layout test from the vitest run.
    - Add an npm script that runs vitest once (`vitest --run`).
    - _Requirements: 1.1, 2.3, 2.5, 2.7_

- [~] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Verify responsive layout in a real browser
  - [ ]* 5.1 Write property test for the layout contract (Playwright + fast-check)
    - Add `file-upload-page/tests/layout.spec.js`. Load `index.html` with `file://`.
    - For generated integer widths in [320, 1920], at least 100 runs, set the viewport and assert all of the following:
      - The heading is not clipped (`scrollWidth <= clientWidth`, and its bounding box is inside the viewport).
      - `document.documentElement.scrollWidth <= window.innerWidth`.
      - The file input's bounding height is at least 44 px.
      - The heading's bottom edge is above the input's top edge.
    - **Property 1: Layout stays clipping-free, overflow-free, and touch-sized across the supported viewport range**
    - **Validates: Requirements 1.5, 3.2, 3.3**

- [~] 6. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Requirement 3.1 (cross-browser rendering within 3 seconds, no console errors) is a manual smoke check and has no automated task. The script avoids console output to support it.
- The heading text follows the design ("Please upload your file in the below box"). Requirement 1.1 also says "lowercase", which conflicts with the capital "P". Confirm which one you want.
- Each task references specific requirements for traceability.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "3.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "1.2"] },
    { "id": 3, "tasks": ["2.3"] },
    { "id": 4, "tasks": ["2.4"] },
    { "id": 5, "tasks": ["2.5"] },
    { "id": 6, "tasks": ["2.6", "5.1"] }
  ]
}
```
