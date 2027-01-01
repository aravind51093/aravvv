# Design Document

## Overview

The Upload_Page is a single static HTML page with minimal inline/embedded CSS and a small amount of vanilla JavaScript. It has no backend, build step, or framework dependency — it is a standalone `.html` file that can be opened directly in a browser.

The page shows:
1. A blue heading reading "Please upload your file in the below box".
2. A native `<input type="file">` control below the heading.
3. A text area next to/below the file input that shows the selected file's name, or an error/status message (unsupported browser, dialog failure, file too large).

The one piece of real "logic" in this feature is the 25MB file size check that runs when the visitor selects a file (Requirement 2.7). Everything else is static markup, CSS positioning/sizing, and thin event wiring around the native file input's built-in behavior (the browser itself owns the file selection dialog, cancel behavior, and single-vs-multiple selection).

## Architecture

Single-file architecture: one HTML document containing a `<style>` block and a `<script>` block. No routing, no server, no persistence.

```mermaid
flowchart TD
    A[Visitor opens page] --> B[Browser renders Heading + File_Input]
    B --> C{Visitor activates File_Input}
    C -->|dialog opens| D[Visitor picks a file or cancels]
    C -->|dialog fails to open| E[Show dialog-error message]
    D -->|cancels| F[Keep previous state unchanged]
    D -->|selects file| G[change event fires with FileList]
    G --> H{file.size < 25MB?}
    H -->|yes| I[Display file name, clear any error]
    H -->|no| J[Reject file, show too-large error, keep previous state]
```

### Why a single static page

Requirements 1 and 3 are almost entirely about rendering, layout, and color — not transformation logic. There is no server round trip (the requirements never mention actually uploading/transmitting the file, only selecting it and showing its name). A static page with a `change` event listener is the simplest design that satisfies every acceptance criterion, so no framework, bundler, or backend is introduced.

## Components and Interfaces

Since this is a single static page, "components" are sections of the DOM plus the one JS function that governs behavior:

### 1. Heading element
- A single text element (e.g. `<h1>`) containing exactly: `Please upload your file in the below box`
- Styled with `color: #0000FF` (Blue) on a non-blue background (page background stays default/white).
- Positioned above the File_Input in normal document flow (no absolute positioning that could reorder it visually), so its bottom edge is always above the File_Input's top edge.
- Uses `overflow-wrap`/`word-break` and no fixed `white-space: nowrap`, so it can wrap instead of clip/truncate at any viewport width from 320px–1920px (Requirement 1.5).

### 2. File_Input element
- A single `<input type="file">`. The browser is responsible for the native file selection dialog, so Requirement 2.2 (open dialog on click/tap/Enter/Space) and Requirement 2.4 (retain state on cancel) are satisfied by native behavior — the page does not need to implement a custom dialog.
- Styled with `min-height: 44px` (and adequate padding) to satisfy the 44px minimum touch target (Requirement 3.3).
- Has no `multiple` attribute, so the browser only ever supplies zero or one file, satisfying "exactly one file is selected at any time" (Requirement 2.5) by construction.

### 3. Status/filename display element
- A single text element (e.g. `<p id="file-status">`) next to the File_Input.
- Three mutually exclusive states:
  - **Empty state**: no text, shown on initial load (Requirement 2.1).
  - **File selected**: shows the file's `name` property, truncated to the first 255 characters if longer (Requirement 2.3).
  - **Error state**: shows one of two error messages — "could not open file dialog" (Requirement 2.6) or "file is too large" (Requirement 2.7 behavior, defined below) or "browser unsupported" (Requirement 3.4).
- Only one message is shown at a time; setting a new state clears the previous one.

### 4. Feature-detection / unsupported-browser handling
- On page load, a small script checks whether `window.File`, `window.FileList`, and `window.FileReader` (or simply whether the `input[type=file]` element's `.files` property exists) are supported.
- If unsupported, the status element shows "Your browser does not support file selection." and the Heading remains visible (Requirement 3.4). The File_Input itself is left in the DOM (browsers without file support will typically render the input as disabled/inert or ignore it, but we do not remove the Heading).

### 5. Change handler (core logic)
Pseudo-interface for the one real function in this design:

```ts
function onFileInputChange(event: Event): void
```

Behavior:
1. Read `event.target.files`.
2. If `files.length === 0` (can happen if a selection is cleared programmatically), leave previous state unchanged.
3. Otherwise take `files[0]`.
4. **Size check (Requirement 2.7)**: if `file.size >= MAX_FILE_SIZE_BYTES` (25 * 1024 * 1024), then:
   - Reset the File_Input's value (`event.target.value = ""`) so the oversized file is not retained as "selected".
   - Show the error message: `"File is too large. Please choose a file smaller than 25MB."` in the status element.
   - Do not change the previously displayed file name — if a valid file was selected before, Requirement 2.4-style "retain previous state" semantics apply (the oversized attempt is treated like a rejected/cancelled selection, not a successful replacement).
5. Otherwise (file is under the limit): display `file.name` (first 255 characters) in the status element, clearing any prior error.

### 6. Dialog-failure handling
- Some browsers/environments can throw or silently fail when `.click()` is invoked programmatically, or the input can be blocked by policy. Since this page relies on the native `<input type="file">` for the dialog (no programmatic `.click()` triggering is required for the default control), the realistic failure path is wrapping any native interaction in a `try/catch` where applicable and showing the dialog-error message (Requirement 2.6) if an exception is observed. Because the browser itself renders and owns the dialog for a plain `<input type="file">`, this path is mostly a defensive fallback rather than a frequently-exercised one.

## Data Models

There is no persistent data model or backend storage. The only piece of state lives in the browser DOM/JS at runtime:

```ts
// Conceptual client-side state (not a persisted schema)
interface UploadPageState {
  selectedFile: File | null;   // the browser's File object, or null in the empty state
  statusMessage: string;       // "" (empty), the file name (truncated to 255 chars), or an error string
  statusKind: "empty" | "filename" | "error-too-large" | "error-dialog" | "error-unsupported";
}
```

- `selectedFile` mirrors `input.files[0]` and is never transmitted anywhere; it only exists to let the displayed file name persist across re-renders if needed.
- `MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024` (25MB using base-2 MB, i.e. 25 * 1024 * 1024 bytes) is a constant used by the size check. Using the binary definition of MB is a judgment call documented here: it is the stricter interpretation (slightly smaller than 25 * 1000 * 1000), which stays safely under any "25MB" limit regardless of which convention a reviewer expects.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

This page is mostly static markup, so most acceptance criteria are one-off rendering/scenario checks (see Testing Strategy below) rather than universal properties. Four pieces of logic do vary meaningfully over a large input space and are covered by the properties below: the viewport-responsive layout contract, file name display/truncation, the file replacement behavior, and the 25MB size-based accept/reject rule.

### Property 1: Layout stays clipping-free, overflow-free, and touch-sized across the supported viewport range

For any viewport width between 320 and 1920 pixels inclusive, the Upload_Page SHALL simultaneously: (a) keep the full Heading text visible with no truncation or clipping, (b) keep the document width within the viewport width with no horizontal scrolling, and (c) render the File_Input with a computed height of at least 44 pixels.

**Validates: Requirements 1.5, 3.2, 3.3**

### Property 2: Displayed file name matches the selected file name, truncated to 255 characters

For any selected file with a name of any length and content, the status element SHALL display exactly the file's name if it is 255 characters or fewer, or exactly the first 255 characters of the name if it is longer.

**Validates: Requirements 2.3**

### Property 3: Selecting a new file fully replaces the previous selection

For any two valid files A and B (B selected after A was already selected), after B is selected the Upload_Page SHALL display B's name (subject to the truncation rule in Property 2) and treat B as the only selected file — no trace of A's name or data remains, and exactly one file is considered selected.

**Validates: Requirements 2.5**

### Property 4: A file is accepted if and only if it is under 25MB, and rejection retains prior state

For any file size in bytes, the Upload_Page SHALL accept and display the file's name when the size is strictly less than 25 * 1024 * 1024 bytes, and SHALL reject the file when the size is greater than or equal to that threshold, showing a "file too large" error message while leaving the previously selected file and displayed name (or empty state) unchanged.

**Validates: Requirements 2.7**

## Error Handling

The page has three distinct error conditions, each surfaced through the same single status element described in Components and Interfaces, so only one message is ever visible at a time:

| Condition | Trigger | Displayed message | Resulting state |
|---|---|---|---|
| File too large | Selected file's `size >= 25 * 1024 * 1024` bytes | "File is too large. Please choose a file smaller than 25MB." | File_Input value is reset; previously selected file/name (or empty state) is retained; Heading and File_Input remain visible and usable. |
| Dialog could not open | An exception/failure is observed when attempting to engage the native file picker | "The file dialog could not be opened. Please try again." | Previous File_Input state (selected file/name or empty) is retained; Heading remains visible. |
| Unsupported browser | Feature detection finds no support for the File API on the input element | "Your browser does not support file selection." | Heading remains visible; File_Input is left in place (browser governs whether it is usable at all). |
| Heading fails to render | Heading element missing/hidden (e.g., CSS/content load failure) | N/A — no message, this is a rendering fallback, not a user-facing error | File_Input SHALL still be displayed and usable, independent of Heading state. |

General principles:
- Errors never block the page: the Heading and File_Input (where supported) stay visible and interactive in every error condition.
- Errors never silently discard a valid, previously-selected file: every rejection path explicitly retains prior state rather than clearing it.
- Only one status message is shown at a time; setting a new message (file name or error) replaces whatever was shown before, consistent with there always being "exactly one" current state (Requirement 2.5).

## Testing Strategy

**Unit / example-based tests** (for rendering and one-off scenarios; see prework classifications above):
- Heading renders the exact text "Please upload your file in the below box" on load (Requirement 1.1).
- Heading computed style has a blue channel greater than red and green channels, on a non-blue background (Requirement 1.2).
- Heading's bounding box is positioned above the File_Input's bounding box with no overlap, at default viewport (Requirement 1.3).
- When the Heading is forcibly removed/hidden, the File_Input remains visible and usable (Requirement 1.4).
- On load, exactly one File_Input is present and empty, with no file name shown (Requirement 2.1).
- When the native dialog is simulated to fail/throw, the dialog-error message is shown and prior state is retained (Requirement 2.6).
- When a selection is cancelled (no `change` event fires), state is unchanged (Requirement 2.4).
- When the File API is feature-detected as absent, the unsupported-browser message is shown and the Heading stays visible (Requirement 3.4).
- Cross-browser/cross-viewport smoke checks that Heading and File_Input render within 3 seconds with no console errors (Requirement 3.1) — treated as an integration/smoke check, not part of the automated unit/property suite.

**Property-based tests** (minimum 100 iterations each, using a JavaScript/TypeScript property-based testing library such as fast-check, since the page's logic is plain JS/TS):

- Property 1 (layout contract): generate random integer viewport widths in [320, 1920], resize/set the viewport, and assert no Heading clipping, no horizontal document overflow, and File_Input height >= 44px.
  **Feature: file-upload-page, Property 1: Layout stays clipping-free, overflow-free, and touch-sized across the supported viewport range**
- Property 2 (name display/truncation): generate random file name strings (including unicode, empty extension, very long names) and assert the displayed name matches the truncation rule.
  **Feature: file-upload-page, Property 2: Displayed file name matches the selected file name, truncated to 255 characters**
- Property 3 (replacement): generate random pairs of (fileA, fileB) with distinct names/sizes, simulate selecting A then B, and assert only B's (truncated) name is displayed and only one file is considered selected.
  **Feature: file-upload-page, Property 3: Selecting a new file fully replaces the previous selection**
- Property 4 (size threshold): generate random file sizes in bytes across a wide range (including values just below, exactly at, and just above 25 * 1024 * 1024), and assert acceptance/rejection matches the threshold rule, with rejection always retaining prior state.
  **Feature: file-upload-page, Property 4: A file is accepted if and only if it is under 25MB, and rejection retains prior state**

Both test types are complementary: property tests exercise the file-name, replacement, size-threshold, and responsive-layout logic across a wide generated input space (where edge cases like exactly-25MB files or very long unicode file names are easy to miss by hand), while unit tests cover the fixed, one-off scenarios (exact heading text/color, initial empty state, dialog/browser failure messages) that don't vary with input.
