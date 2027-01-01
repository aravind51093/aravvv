# Design Document: ADB Devices Tool

## Overview

A GUI toolbox for Android devices connected over adb. The user sees a device list, a toolbox of clickable buttons (Back, Home, Enter, Recents, Volume, Power, Screenshot-free basics, Tap, Swipe), and a text field that types text on the selected device through `adb shell input text`.

The design reuses the logic in the existing `adb_devices.py` (`run_adb`, `list_devices`, `collect_details`, `send_input`, `send_text`, `pick_serial`). That logic is treated as the core adb layer. The toolbox adds a UI-independent controller (action registry and validation) and a thin view. The `server/` and `web/` folders are a calendar skeleton and are not used by this feature.

Assumptions (to confirm in requirements):
- The toolbox is a local GUI that runs on the user's machine where `adb` is installed. No remote access.
- Core adb layer is reused as is, with one hardening change: text and key arguments are never interpolated into a shell string without quoting.

## Architecture

```mermaid
graph TD
    View[Toolbox View: device list, buttons, text box, log] --> Ctrl[Toolbox Controller]
    Ctrl --> Reg[Action Registry]
    Ctrl --> Val[Input Validator / Text Encoder]
    Ctrl --> Adb[adb layer: adb_devices.py]
    Adb --> Proc[adb process]
    Proc --> Dev[(Android device)]
```

## Main Workflow

```mermaid
sequenceDiagram
    participant U as User
    participant V as View
    participant C as Controller
    participant A as adb layer
    U->>V: open tool
    V->>C: refreshDevices()
    C->>A: list_devices()
    A-->>C: devices
    C-->>V: device list, auto-select if exactly one online
    U->>V: click "Home"
    V->>C: runAction("home", serial)
    C->>A: send_input(serial, keyevent, KEYCODE_HOME)
    A-->>C: ok / error
    C-->>V: log entry
    U->>V: type "hello world", click Send
    V->>C: sendText(serial, "hello world")
    C->>A: send_text(serial, "hello%sworld")
    C-->>V: log entry
```

## Data Models

```pascal
STRUCTURE Device
  serial: String
  state: String            // "device" | "offline" | "unauthorized" | ...
  adbInfo: String
END STRUCTURE

STRUCTURE ToolAction
  id: String               // "back", "home", ...
  label: String            // button caption
  kind: Enum { KEY, TAP, SWIPE }
  keycode: String OR NULL  // for KEY
  params: List<ParamSpec>  // for TAP / SWIPE (coordinates, duration)
END STRUCTURE

STRUCTURE ParamSpec
  name: String
  min: Integer
  max: Integer OR NULL
  optional: Boolean
END STRUCTURE

STRUCTURE ActionResult
  VARIANT Ok(message: String)
  VARIANT Failure(message: String)
END STRUCTURE

STRUCTURE ToolboxState
  devices: List<Device>
  selectedSerial: String OR NULL
  busy: Boolean
  log: List<LogEntry>
END STRUCTURE
```

Default action registry:

```pascal
REGISTRY ← [
  ToolAction("back",     "Back",     KEY, "KEYCODE_BACK"),
  ToolAction("home",     "Home",     KEY, "KEYCODE_HOME"),
  ToolAction("recents",  "Recents",  KEY, "KEYCODE_APP_SWITCH"),
  ToolAction("enter",    "Enter",    KEY, "KEYCODE_ENTER"),
  ToolAction("delete",   "Delete",   KEY, "KEYCODE_DEL"),
  ToolAction("vol_up",   "Vol +",    KEY, "KEYCODE_VOLUME_UP"),
  ToolAction("vol_down", "Vol -",    KEY, "KEYCODE_VOLUME_DOWN"),
  ToolAction("power",    "Power",    KEY, "KEYCODE_POWER"),
  ToolAction("tap",      "Tap",      TAP,   params: [x>=0, y>=0]),
  ToolAction("swipe",    "Swipe",    SWIPE, params: [x1>=0, y1>=0, x2>=0, y2>=0, duration_ms>=1 optional])
]
```

## Components and Interfaces

The Toolbox Controller exposes the procedures below, each with formal specifications. They call the adb layer (`adb_devices.py`) and are used by the view.

### refreshDevices

```pascal
PROCEDURE refreshDevices(state)
  INPUT: state of ToolboxState
  OUTPUT: updated state

  SEQUENCE
    TRY
      devices ← list_devices()
    CATCH error
      appendLog(state, Failure(error.message))
      state.devices ← []
      state.selectedSerial ← NULL
      RETURN state
    END TRY

    state.devices ← devices
    online ← FILTER devices WHERE state = "device"

    IF state.selectedSerial NOT IN serials(online) THEN
      state.selectedSerial ← NULL
    END IF
    IF state.selectedSerial IS NULL AND LENGTH(online) = 1 THEN
      state.selectedSerial ← online[0].serial
    END IF
    RETURN state
  END SEQUENCE
END PROCEDURE
```

**Preconditions:** `adb` is on PATH (checked once at startup).
**Postconditions:**
- `selectedSerial` is NULL or the serial of an online device.
- With exactly one online device and no valid prior selection, that device is selected.
- Errors never propagate to the view; they appear in the log.

### runAction

```pascal
PROCEDURE runAction(state, actionId, serial, args)
  INPUT: state, actionId: String, serial: String OR NULL, args: List<String>
  OUTPUT: ActionResult

  SEQUENCE
    IF serial IS NULL OR serial NOT IN onlineSerials(state) THEN
      RETURN Failure("No online device selected")
    END IF

    action ← REGISTRY.find(actionId)
    IF action IS NULL THEN RETURN Failure("Unknown action") END IF

    IF action.kind = KEY THEN
      inputArgs ← ["keyevent", action.keycode]
    ELSE
      parsed ← validateParams(action.params, args)
      IF parsed IS Failure THEN RETURN parsed END IF
      inputArgs ← [action.kind.lowercase] + parsed.values
    END IF

    RETURN execute(serial, inputArgs)
  END SEQUENCE
END PROCEDURE
```

**Preconditions:** `state` reflects the last `refreshDevices`.
**Postconditions:**
- No adb call is made unless the device is online and all params pass validation.
- KEY actions use only keycodes from the registry (no user-supplied keycode reaches the shell).
- Returns exactly one `ActionResult`.

### sendText

```pascal
PROCEDURE sendText(state, serial, text)
  INPUT: state, serial: String OR NULL, text: String
  OUTPUT: ActionResult

  SEQUENCE
    IF serial IS NULL OR serial NOT IN onlineSerials(state) THEN
      RETURN Failure("No online device selected")
    END IF
    IF text = "" THEN RETURN Failure("Text is empty") END IF
    IF containsNonAscii(text) OR containsControlChars(text) THEN
      RETURN Failure("Only printable ASCII is supported by 'input text'")
    END IF

    encoded ← encodeForInputText(text)
    RETURN execute(serial, ["text", encoded])
  END SEQUENCE
END PROCEDURE
```

```pascal
PROCEDURE encodeForInputText(text)
  INPUT: text: printable ASCII String
  OUTPUT: String

  SEQUENCE
    result ← ""
    FOR each ch IN text DO
      IF ch = " " THEN
        result ← result + "%s"
      ELSE IF ch = "%" THEN
        result ← result + "%%"      // literal percent; verify on target Android versions
      ELSE
        result ← result + ch
      END IF
    END FOR
    RETURN result
  END SEQUENCE
END PROCEDURE
```

**Loop Invariant (encode):** `result` is the encoding of the characters processed so far.
**Postconditions (encode):** output contains no space; decoding `%s` to space gives back the input.
**Note:** `send_input` already applies `shlex.quote` to each argument so shell metacharacters (`;`, `&`, `$`, quotes) in the text are not interpreted by the device shell.

### execute

```pascal
PROCEDURE execute(serial, inputArgs)
  INPUT: serial: String, inputArgs: List<String>
  OUTPUT: ActionResult

  SEQUENCE
    TRY
      send_input(serial, inputArgs...)
      RETURN Ok("sent: " + join(inputArgs))
    CATCH RuntimeError, TimeoutExpired AS e
      RETURN Failure(e.message)
    END TRY
  END SEQUENCE
END PROCEDURE
```

### validateParams

```pascal
PROCEDURE validateParams(specs, args)
  INPUT: specs: List<ParamSpec>, args: List<String>
  OUTPUT: Success(values: List<String>) OR Failure

  SEQUENCE
    required ← COUNT specs WHERE NOT optional
    IF LENGTH(args) < required OR LENGTH(args) > LENGTH(specs) THEN
      RETURN Failure("Wrong number of values")
    END IF
    FOR i FROM 0 TO LENGTH(args) - 1 DO
      ASSERT all args[0..i-1] are valid integers within bounds
      IF NOT isInteger(args[i]) THEN RETURN Failure(specs[i].name + " must be an integer") END IF
      n ← toInteger(args[i])
      IF n < specs[i].min OR (specs[i].max IS NOT NULL AND n > specs[i].max) THEN
        RETURN Failure(specs[i].name + " out of range")
      END IF
    END FOR
    RETURN Success(args)
  END SEQUENCE
END PROCEDURE
```

**Loop Invariant:** every `args[j]` with `j < i` is an integer within its spec bounds.

### View behavior

```pascal
PROCEDURE onButtonClick(actionId)
  SEQUENCE
    IF state.busy THEN RETURN END IF           // ignore double-clicks while a command runs
    state.busy ← TRUE
    result ← runAction(state, actionId, state.selectedSerial, readParamFields(actionId))
    appendLog(state, result)
    state.busy ← FALSE
  END SEQUENCE
END PROCEDURE
```

Buttons and the Send button are disabled while `busy` or when no online device is selected. The command runs off the UI thread so the window stays responsive (adb timeout is 30 s via `run_adb`).

## Example Usage

```pascal
SEQUENCE
  state ← refreshDevices(newState())            // one phone online -> auto-selected
  result ← runAction(state, "home", state.selectedSerial, [])
  // Ok("sent: keyevent KEYCODE_HOME")

  result ← sendText(state, state.selectedSerial, "hello world; rm -rf /")
  // adb shell "input text 'hello%sworld;%srm%s-rf%s/'"  (quoted, harmless text)

  result ← runAction(state, "tap", state.selectedSerial, ["540", "1200"])
  result ← runAction(state, "tap", state.selectedSerial, ["abc", "1"])
  // Failure("x must be an integer"), no adb call
END SEQUENCE
```

## Correctness Properties

### Property 1: adb is only invoked for online devices

For all states and actions, `adb` is invoked only if the selected serial is in the online device list.

**Validates: Requirements 3.3, 5.4**

### Property 2: Text encoding round trip

For all printable-ASCII strings `t`, `decode(encodeForInputText(t)) = t` and the encoding contains no space.

**Validates: Requirements 5.1, 5.7**

### Property 3: Text is a single shell word

For all text `t`, the shell command built by `send_input` equals `input text <one single shell word>` (shell metacharacters in `t` do not split or terminate the command).

**Validates: Requirements 5.8, 8.1, 8.2**

### Property 4: Keycodes come from the registry

For all KEY actions, the keycode sent is a member of the registry.

**Validates: Requirements 3.2**

### Property 5: Tap/swipe calls require valid parameters

For all TAP/SWIPE inputs, an adb call is made if and only if `validateParams` succeeds.

**Validates: Requirements 4.3, 4.4, 4.5, 4.6**

### Property 6: Selection invariant after refresh

After `refreshDevices`, `selectedSerial` is NULL or refers to an online device; exactly one online device implies it is selected when nothing valid was selected.

**Validates: Requirements 1.5, 1.6**

### Property 7: adb failures never raise

For all failures raised by adb (non-zero exit, timeout), `runAction` and `sendText` return `Failure` and never raise.

**Validates: Requirements 1.3, 6.2**

## Error Handling

| Scenario | Condition | Response | Recovery |
|---|---|---|---|
| adb missing | `which adb` fails at startup | Show error banner, disable toolbox | Install platform-tools, restart |
| No devices | `list_devices()` is empty | Empty list message | Connect device, press Refresh |
| Device unauthorized/offline | state not `device` | Shown greyed out, not selectable | Accept USB debugging prompt, Refresh |
| Several devices, none chosen | online count > 1 | Buttons disabled until user selects | User selects a device |
| Command fails or times out | adb non-zero exit or 30 s | Failure line in log | User retries |
| Invalid input | non-integer, out of range, non-ASCII text | Failure line in log, no adb call | User corrects input |
| Device disconnects mid-use | adb error | Failure logged, auto refresh of list | Reconnect |

## Testing Strategy

- **Unit:** `encodeForInputText`, `validateParams`, registry lookup, `refreshDevices` selection rules, `execute` error mapping with a fake adb layer.
- **Property-based:** Properties 2, 3, 5 and 6 using Hypothesis (Python, since the adb layer is Python) with generated strings, integer lists, and device lists.
- **Integration:** run against a fake `adb` executable on PATH that records its argv; optionally a manual smoke test with a real device.

## Security Considerations

- Text and values always pass through `shlex.quote`; user input never forms part of a shell command unquoted.
- Keycodes come from the registry only.
- The tool is local only and does not open a network listener.

## Dependencies

- Android platform-tools (`adb`) on PATH.
- Existing `adb_devices.py` as the adb layer.
- A GUI toolkit for the view (open decision, see below).

## Open Decisions

- **GUI toolkit / host:** Confirmed — Tkinter (Python desktop GUI, no extra dependency, same language as `adb_devices.py`). The browser UI alternative (using `server/` + `web/` with a local HTTP API wrapping adb) was not selected. The design above remains toolkit-independent at the controller level; the view layer is Tkinter.
- **Non-ASCII text:** `input text` does not support it; out of scope unless requested.
