# Implementation Plan: ADB Devices Tool

## Overview

Implementation is in Python. The existing `adb_devices.py` stays the adb layer and gets hardening changes. A new toolkit-independent `toolbox_controller.py` holds the models, Action_Registry, validation, text encoding and controller procedures. A new Tkinter view in `toolbox_view.py` runs adb commands on a worker thread. Property tests use Hypothesis and live in `tests/`. Tests use a fake adb layer (injected callables) or a fake `adb` executable, never a real device.

## Tasks

- [ ] 1. Harden the adb layer in `adb_devices.py`
  - [-] 1.1 Add value validation and error mapping to the adb layer
    - Add a helper that rejects any user-supplied value longer than 1,000 characters or containing a null character, raising `ValueError`/`RuntimeError` before any subprocess is started
    - Call the helper from `send_input` for every argument, keeping `shlex.quote` on each argument
    - Make `run_adb` surface `FileNotFoundError` (adb not installed) and `subprocess.TimeoutExpired` as distinguishable errors (for example `AdbUnavailableError` and the existing timeout) so the controller can tell timeout, non-zero exit and unavailable apart; keep the non-zero exit code available on the raised error
    - Keep existing CLI behaviour in `main`/`interactive` working
    - _Requirements: 5.8, 6.2, 6.3, 6.4, 8.1, 8.4_

  - [ ]* 1.2 Write property test for single-shell-word text
    - File: `tests/test_adb_layer_properties.py`
    - Patch `run_adb` to capture the shell command; use Hypothesis text strategies including all listed metacharacters
    - **Property 3: Text is a single shell word**
    - **Validates: Requirements 5.8, 8.1, 8.2**

  - [ ]* 1.3 Write unit tests for adb layer hardening
    - File: `tests/test_adb_layer.py`
    - Cover: value over 1,000 characters rejected, null character rejected, no subprocess call on rejection, FileNotFoundError mapping, timeout mapping, non-zero exit carries exit code
    - _Requirements: 6.2, 6.3, 6.4, 8.4_

- [ ] 2. Build controller models, registry, encoder and validator
  - [-] 2.1 Create `toolbox_controller.py` with data models and pure functions
    - Define `Device`, `ParamSpec`, `ToolAction` (kind KEY/TAP/SWIPE), `Ok`/`Failure` ActionResult, `LogEntry`, `ToolboxState`
    - Define the default `REGISTRY` (back, home, recents, enter, delete, vol_up, vol_down, power, tap, swipe) with the keycodes and ParamSpecs from the design, plus a lookup function
    - Implement `encode_for_input_text` (space to `%s`, `%` to `%%`), a printable-ASCII/length check (1 to 500 characters), and `validate_params` (count check, whole-number integer check, inclusive min/max, failure names the parameter)
    - _Requirements: 3.2, 4.1, 4.2, 4.3, 4.4, 4.5, 5.2, 5.3, 5.5, 5.7_

  - [ ]* 2.2 Write property test for text encoding round trip
    - File: `tests/test_encoding_properties.py`
    - **Property 2: Text encoding round trip**
    - **Validates: Requirements 5.1, 5.7**

- [ ] 3. Implement controller procedures
  - [~] 3.1 Implement `refresh_devices`, `run_action`, `send_text`, `execute`, busy handling and log
    - Inject the adb layer functions (list, send_input) so tests can use a fake
    - `refresh_devices`: on error log exactly one Failure, set empty list and clear selection, never raise; clear selection if no longer an Online_Device; auto-select when exactly one Online_Device and no valid selection; expose an empty-list/no-devices indicator for the view
    - `select_device`: accept only Online_Devices, ignore others and leave Selected_Serial unchanged
    - `run_action`/`send_text`: reject with Failure (no adb call) when no Online_Device is selected, unknown action, invalid params, or invalid text; KEY actions use only registry keycodes; call adb exactly once on valid input
    - `execute`: map non-zero exit (with exit code), timeout and adb-unavailable to Failure naming the action and serial; return Ok naming the action and serial on success; never raise; no automatic retry
    - Busy_State: ignore (no adb call, no queueing) when busy; set busy before the adb call and clear it after the result is recorded, including on failure; append exactly one Log entry per action in order
    - Keep text and parameter values as separate arguments to the adb layer, never concatenated into a command string
    - _Requirements: 1.3, 1.5, 1.6, 1.8, 2.1, 2.2, 2.3, 2.5, 2.6, 3.1, 3.3, 3.4, 3.5, 3.6, 4.6, 4.7, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4, 7.2, 7.3, 7.4, 7.5, 8.3_

  - [ ]* 3.2 Write property test for adb only invoked for online devices
    - File: `tests/test_online_only_properties.py`
    - **Property 1: adb is only invoked for online devices**
    - **Validates: Requirements 3.3, 5.4**

  - [ ]* 3.3 Write property test for registry keycodes
    - File: `tests/test_keycode_properties.py`
    - **Property 4: Keycodes come from the registry**
    - **Validates: Requirements 3.2**

  - [ ]* 3.4 Write property test for tap/swipe parameter validation
    - File: `tests/test_gesture_properties.py`
    - **Property 5: Tap/swipe calls require valid parameters**
    - **Validates: Requirements 4.3, 4.4, 4.5, 4.6**

  - [ ]* 3.5 Write property test for selection invariant after refresh
    - File: `tests/test_selection_properties.py`
    - **Property 6: Selection invariant after refresh**
    - **Validates: Requirements 1.5, 1.6**

  - [ ]* 3.6 Write property test for adb failures never raising
    - File: `tests/test_failure_properties.py`
    - **Property 7: adb failures never raise**
    - **Validates: Requirements 1.3, 6.2**

  - [ ]* 3.7 Write unit tests for controller behaviour
    - File: `tests/test_controller.py`
    - Cover: busy click ignored and not queued, busy cleared after failure/timeout, exactly one Log entry per action, empty device list message flag, Failure for each text rule (empty, non-ASCII, over 500, no device, adb failure), unavailable adb Failure, selecting an offline device is ignored
    - _Requirements: 1.3, 1.8, 2.2, 3.4, 5.2, 5.3, 5.4, 5.5, 5.6, 6.4, 7.2, 7.5_

- [~] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Build the Tkinter view
  - [~] 5.1 Create `toolbox_view.py` with the layout and worker-thread execution
    - Device list (serial and state, offline/unauthorized rows styled differently and not selectable), Refresh control, key buttons generated from the registry, Tap and Swipe parameter entries with buttons, text field with Send, and a Log pane
    - Run every controller action on a worker thread; post results back to the UI thread with `after`/a queue so the window stays responsive
    - Append Log entries below earlier ones within 1 second; re-enable controls within 500 ms of the result
    - Disable action buttons and the text-send control when no Online_Device is selected or while busy; keep text field content unchanged on any Failure and clear it only on success if desired by the design
    - Show the empty-list message when no devices are connected
    - _Requirements: 1.1, 1.2, 1.4, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 6.5, 6.6, 7.1, 7.4, 7.6_

  - [~] 5.2 Add startup flow and adb-missing handling
    - Add `main()` with `if __name__ == "__main__"` entry: check `shutil.which("adb")`; if missing show an error banner, an empty device list, and disable all controls including Refresh
    - Otherwise run an initial device refresh on startup (off the UI thread)
    - _Requirements: 1.1, 1.7_

  - [ ]* 5.3 Write unit tests for the view
    - File: `tests/test_view.py`
    - Use a fake controller; skip tests when no display is available
    - Cover: controls disabled with no selection and while busy, non-online row not selectable, Log order, adb-missing banner disables Refresh and all controls
    - _Requirements: 1.4, 1.7, 2.4, 6.6, 7.1_

- [~] 6. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests use Hypothesis and validate the correctness properties in the design
- Unit tests validate specific examples and edge cases
- Install test dependencies with `pip install pytest hypothesis`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.2", "3.1"] },
    { "id": 2, "tasks": ["3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "5.1"] },
    { "id": 3, "tasks": ["5.2"] },
    { "id": 4, "tasks": ["5.3"] }
  ]
}
```
