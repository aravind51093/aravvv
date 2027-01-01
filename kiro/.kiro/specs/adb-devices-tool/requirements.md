# Requirements Document

## Introduction

The ADB Devices Tool is a local desktop GUI application, built with Python's Tkinter toolkit, that lets a user control an Android device connected over `adb` without typing shell commands. The application shows a list of connected devices, a toolbox of buttons for common key events (Back, Home, Enter, Recents, Delete, Volume, Power) and gestures (Tap, Swipe), and a text field that types text on the selected device using `adb shell input text`. The tool reuses the existing adb layer in `adb_devices.py` (`run_adb`, `list_devices`, `send_input`, `send_text`, `pick_serial`) and adds a toolkit-independent controller (action registry and input validation) plus a Tkinter view. The tool runs entirely on the user's machine against locally attached or network-adb-connected devices; it has no remote access or network listener of its own.

## Glossary

- **Toolbox**: The Tkinter desktop application described by this document.
- **Toolbox_View**: The Tkinter UI layer (device list, buttons, text field, log pane).
- **Toolbox_Controller**: The toolkit-independent logic layer that validates input, looks up actions in the Action_Registry, and calls the ADB_Layer.
- **ADB_Layer**: The existing code in `adb_devices.py` (`run_adb`, `list_devices`, `send_input`, `send_text`, `pick_serial`) that shells out to the `adb` executable.
- **Action_Registry**: The fixed list of supported `ToolAction` entries (back, home, recents, enter, delete, vol_up, vol_down, power, tap, swipe) with their keycodes or parameter specs.
- **Device**: A record with `serial`, `state` (`device`, `offline`, `unauthorized`, or other), and `adbInfo` returned by `adb devices -l`.
- **Online_Device**: A Device whose `state` equals `"device"`.
- **Selected_Serial**: The serial of the Device currently chosen in the Toolbox_View, or none.
- **ToolAction**: An entry in the Action_Registry identified by `id`, with a `kind` of `KEY`, `TAP`, or `SWIPE`.
- **Key_Action**: A ToolAction of kind `KEY`, associated with exactly one adb keycode from the Action_Registry.
- **Gesture_Action**: A ToolAction of kind `TAP` or `SWIPE`, associated with a list of integer ParamSpecs.
- **ParamSpec**: A named parameter definition for a Gesture_Action with a minimum value, an optional maximum value, and an optional/required flag.
- **ActionResult**: The outcome of running a ToolAction or sending text, either `Ok` with a message or `Failure` with a message.
- **Log**: The ordered list of ActionResult entries shown to the user in the Toolbox_View.
- **Busy_State**: The Toolbox_Controller flag that is true while an adb command is in flight.
- **Printable_ASCII_Text**: A string containing only ASCII characters in the range 0x20 to 0x7E.

## Requirements

### Requirement 1: Display and refresh the device list

**User Story:** As a user, I want to see which Android devices are connected over adb, so that I can choose the one I want to control.

#### Acceptance Criteria

1. WHEN the Toolbox starts, THE Toolbox_Controller SHALL call the ADB_Layer to list devices and display each returned Device's serial and state in the Toolbox_View within 5 seconds of the ADB_Layer returning.
2. WHEN the user activates the refresh control, THE Toolbox_Controller SHALL re-query the ADB_Layer for the current device list and replace the Toolbox_View contents with the result within 5 seconds of the ADB_Layer returning.
3. IF the ADB_Layer raises an error while listing devices, THEN THE Toolbox_Controller SHALL record exactly one Failure entry in the Log, SHALL present an empty device list in the Toolbox_View, and SHALL NOT propagate the error to the caller.
4. WHILE a Device's state is not `"device"`, THE Toolbox_View SHALL display that Device with its state text shown, with a style that differs from Online_Devices, and SHALL reject any attempt to select it, leaving the Selected_Serial unchanged.
5. WHEN the refreshed device list no longer contains the Selected_Serial as an Online_Device, THE Toolbox_Controller SHALL clear the Selected_Serial so that no Device is selected.
6. WHEN the refreshed device list contains exactly one Online_Device and the Selected_Serial is not already a valid Online_Device, THE Toolbox_Controller SHALL set the Selected_Serial to that Online_Device's serial.
7. IF `adb` is not found on PATH at startup, THEN THE Toolbox_View SHALL show an error banner indicating that adb was not found, SHALL display an empty device list, and SHALL disable all toolbox controls, including the refresh control.
8. WHEN the refreshed device list contains zero Devices and the ADB_Layer raised no error, THE Toolbox_View SHALL display an empty device list and a message indicating that no devices are connected.

### Requirement 2: Select a device

**User Story:** As a user with multiple devices connected, I want to pick which device receives my commands, so that I control the right one.

#### Acceptance Criteria

1. WHEN the user selects an Online_Device in the Toolbox_View, THE Toolbox_Controller SHALL set the Selected_Serial to that device's serial, and THE Toolbox_View SHALL visually mark that device as selected and enable the action buttons and the text-send control.
2. IF the user attempts to select a Device that is not an Online_Device, THEN THE Toolbox_View SHALL ignore the attempt, and THE Toolbox_Controller SHALL leave the Selected_Serial unchanged.
3. WHEN the user selects a different Online_Device while another Online_Device is selected, THE Toolbox_Controller SHALL replace the Selected_Serial with the newly selected device's serial, and THE Toolbox_View SHALL mark only the newly selected device as selected.
4. WHILE no Online_Device is selected, THE Toolbox_View SHALL disable the action buttons and the text-send control.
5. WHEN the Selected_Serial's Device transitions from an Online_Device to a state other than `"device"`, THE Toolbox_Controller SHALL clear the Selected_Serial, and THE Toolbox_View SHALL remove the selected marking and disable the action buttons and the text-send control within 1 second of the device list being refreshed.
6. WHEN the Selected_Serial's Device is absent from a refreshed device list, THE Toolbox_Controller SHALL clear the Selected_Serial, and THE Toolbox_View SHALL remove the selected marking and disable the action buttons and the text-send control within 1 second of the device list being refreshed.

### Requirement 3: Send key-event actions

**User Story:** As a user, I want to click buttons for Back, Home, Enter, Recents, Delete, Volume, and Power, so that I can navigate the device without a keyboard.

#### Acceptance Criteria

1. WHEN the user clicks a Key_Action button while an Online_Device is selected, THE Toolbox_Controller SHALL send exactly one key event, using the keycode mapped to that button in the Action_Registry, to the Selected_Serial through the ADB_Layer.
2. THE Toolbox_Controller SHALL send only keycodes that are present in the Action_Registry; THE Toolbox_Controller SHALL NOT accept a user-supplied keycode for a Key_Action button.
3. IF no Online_Device is selected when a Key_Action button is clicked, THEN THE Toolbox_Controller SHALL return a Failure result indicating that no device is selected, SHALL NOT call the ADB_Layer, and SHALL leave the device selection unchanged.
4. WHEN a Key_Action button is clicked, THE Toolbox_Controller SHALL record exactly one ActionResult in the Log for that click, whether the result is an early Failure (e.g., no Online_Device selected) or the outcome of a completed ADB_Layer call.
5. WHEN the ADB_Layer call for a Key_Action completes successfully, THE Toolbox_Controller SHALL return an Ok result within 30 seconds of the click.
6. IF the ADB_Layer call for a Key_Action returns an error or does not complete within 30 seconds of the click, THEN THE Toolbox_Controller SHALL return a Failure result indicating the cause (ADB error or timeout), SHALL NOT automatically retry the key event, and SHALL leave the Selected_Serial unchanged.

### Requirement 4: Send tap and swipe gestures

**User Story:** As a user, I want to send tap and swipe gestures with specific coordinates, so that I can interact with on-screen content.

#### Acceptance Criteria

1. WHEN the user submits a Tap action with coordinate values, THE Toolbox_Controller SHALL validate the values against the Tap ParamSpecs before calling the ADB_Layer.
2. WHEN the user submits a Swipe action with coordinate values and an optional duration value, THE Toolbox_Controller SHALL validate the values against the Swipe ParamSpecs before calling the ADB_Layer.
3. IF a submitted parameter value is not a whole-number integer (for example empty, non-numeric, or containing a decimal point), THEN THE Toolbox_Controller SHALL return a Failure result naming the invalid parameter, SHALL record that Failure in the Log, and SHALL NOT call the ADB_Layer.
4. IF a submitted parameter value is an integer below the minimum or above the maximum defined in its ParamSpec (inclusive bounds), THEN THE Toolbox_Controller SHALL return a Failure result naming the out-of-range parameter, SHALL record that Failure in the Log, and SHALL NOT call the ADB_Layer.
5. IF the number of submitted parameter values is fewer than the number of required ParamSpecs or more than the total number of ParamSpecs for the action, THEN THE Toolbox_Controller SHALL return a Failure result stating the accepted number of values, SHALL record that Failure in the Log, and SHALL NOT call the ADB_Layer.
6. WHEN all submitted parameter values for a Gesture_Action pass validation, THE Toolbox_Controller SHALL call the ADB_Layer exactly once with the validated values and add the resulting ActionResult to the Log.
7. IF the ADB_Layer call for a Gesture_Action returns a failure or does not respond, THEN THE Toolbox_Controller SHALL return a Failure result indicating that the gesture was not delivered and SHALL add the failed ActionResult to the Log.

### Requirement 5: Send text to the device

**User Story:** As a user, I want to type text into a field and send it to the device, so that I can fill in text fields on the device without using its on-screen keyboard.

#### Acceptance Criteria

1. WHEN the user submits Printable_ASCII_Text of 1 to 500 characters through the text field while an Online_Device is selected, THE Toolbox_Controller SHALL encode the text, send it to the Selected_Serial through the ADB_Layer using `input text`, and record an Ok ActionResult in the Log after the ADB_Layer call returns success.
2. IF the submitted text is empty (0 characters), THEN THE Toolbox_Controller SHALL return a Failure result indicating that text is required, record the Failure in the Log, SHALL NOT call the ADB_Layer, and keep the text field content unchanged.
3. IF the submitted text contains any character outside the printable ASCII range (code points 0x20 to 0x7E), THEN THE Toolbox_Controller SHALL return a Failure result stating that only printable ASCII is supported, record the Failure in the Log, SHALL NOT call the ADB_Layer, and keep the text field content unchanged.
4. IF no Online_Device is selected when text is submitted, THEN THE Toolbox_Controller SHALL return a Failure result indicating that no online device is selected, record the Failure in the Log, SHALL NOT call the ADB_Layer, and keep the text field content unchanged.
5. IF the submitted text is longer than 500 characters, THEN THE Toolbox_Controller SHALL return a Failure result indicating the 500-character limit, record the Failure in the Log, SHALL NOT call the ADB_Layer, and keep the text field content unchanged.
6. IF the ADB_Layer call fails or does not complete within 30 seconds, THEN THE Toolbox_Controller SHALL return a Failure result indicating the send failed, record the Failure in the Log, and keep the text field content unchanged.
7. THE Toolbox_Controller SHALL encode each space character in the submitted text as `%s` and each literal percent character as `%%` before sending it to the ADB_Layer.
8. THE ADB_Layer SHALL pass the encoded text to the device shell as a single quoted shell argument, so that shell metacharacters in the original text (including quotes, `;`, `&`, `|`, `$`, backticks, `<`, `>`, `(`, `)`, `\`) are not interpreted by the shell.

### Requirement 6: Report command outcomes

**User Story:** As a user, I want to see whether each action I triggered succeeded or failed, so that I know whether to retry.

#### Acceptance Criteria

1. WHEN an adb command invoked by the Toolbox_Controller exits with exit code 0 within 30 seconds, THE Toolbox_Controller SHALL record exactly one Ok ActionResult in the Log, identifying the action and the target device serial.
2. IF an adb command invoked by the Toolbox_Controller exits with a non-zero exit code, THEN THE Toolbox_Controller SHALL record exactly one Failure ActionResult in the Log, identifying the action and the target device serial and including the exit code, and SHALL NOT raise an error to the caller.
3. IF an adb command invoked by the Toolbox_Controller does not complete within 30 seconds, THEN THE Toolbox_Controller SHALL terminate the command, record exactly one Failure ActionResult in the Log indicating a timeout, and SHALL NOT raise an error to the caller.
4. IF the adb executable cannot be started (for example, it is not installed or not found), THEN THE Toolbox_Controller SHALL record exactly one Failure ActionResult in the Log indicating adb is unavailable, and SHALL NOT raise an error to the caller.
5. WHEN the Toolbox_Controller records an ActionResult, THE Toolbox_View SHALL display the new Log entry within 1 second, below all previously displayed entries.
6. THE Toolbox_View SHALL display Log entries in ascending order of the time they were recorded, with the earliest entry first.

### Requirement 7: Prevent concurrent and invalid commands

**User Story:** As a user, I want the toolbox to ignore accidental double-clicks and stay responsive, so that I don't send duplicate or conflicting commands.

#### Acceptance Criteria

1. WHILE the Busy_State is true, THE Toolbox_View SHALL display every action button and the text-send control in a disabled state that does not accept clicks or keyboard activation.
2. WHEN the user clicks an action button while the Busy_State is true, THE Toolbox_Controller SHALL ignore the click, SHALL NOT call the ADB_Layer, and SHALL NOT queue the click for later execution.
3. WHEN the Toolbox_Controller begins running an action, THE Toolbox_Controller SHALL set the Busy_State to true before calling the ADB_Layer.
4. WHEN an action's ActionResult is recorded, THE Toolbox_Controller SHALL set the Busy_State to false and THE Toolbox_View SHALL re-enable the action buttons and the text-send control within 500 ms.
5. IF an action ends with an error or a timeout, THEN THE Toolbox_Controller SHALL record an ActionResult with a failure status and SHALL set the Busy_State to false, so that the action buttons and the text-send control are not left disabled.
6. WHILE an adb command is in flight, THE Toolbox_View SHALL run the command outside the Tkinter UI thread and SHALL process user interaction events (such as window move, resize, and close) with a delay of no more than 200 ms.

### Requirement 8: Harden shell argument handling

**User Story:** As a user, I want the tool to be safe against malformed or malicious input, so that typed text or parameters cannot execute unintended commands on the device shell.

#### Acceptance Criteria

1. WHEN the ADB_Layer builds a device shell command that includes user-supplied text or parameter values, THE ADB_Layer SHALL quote each user-supplied value so that the shell metacharacters ; & | $ ` \ " ' < > ( ) * ? ! newline and space are treated as literal characters.
2. WHEN user-supplied text contains shell metacharacters, THE ADB_Layer SHALL deliver the text to the device with every character unchanged, so that the received text is identical to the entered text.
3. THE Toolbox_Controller SHALL pass user-supplied text and parameter values to the ADB_Layer as separate argument values, and SHALL NOT concatenate them into a shell command string.
4. IF a user-supplied value is longer than 1,000 characters or contains a null character, THEN THE ADB_Layer SHALL reject the value, SHALL NOT send any command to the device, and SHALL return an error indicating the value is invalid.

## Non-Functional Notes

- The Toolbox is a local-only desktop application with no network listener.
- The Toolbox runs on Python with Tkinter as the GUI toolkit, consistent with the existing `adb_devices.py` implementation language.
- Non-ASCII text input is explicitly out of scope because `adb shell input text` does not support it.
