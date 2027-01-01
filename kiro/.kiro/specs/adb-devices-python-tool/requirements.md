# Requirements Document

## Introduction

This feature is a Python tool that lists Android devices connected to the host through the Android Debug Bridge (ADB). The tool runs the `adb devices -l` command, parses the output into structured device records, and presents the records as human-readable text or JSON. The tool is a new, standalone implementation and is independent of any earlier ADB-related specs or scripts in the workspace.

## Glossary

- **ADB_Tool**: The Python command-line tool that lists connected Android devices.
- **ADB_Executable**: The `adb` program from the Android SDK platform-tools, located through the system PATH or an explicit path.
- **Device_Runner**: The component of the ADB_Tool that invokes the ADB_Executable as a subprocess and captures its output.
- **Device_Parser**: The component of the ADB_Tool that converts raw `adb devices -l` output into Device_Record objects.
- **Device_Record**: A structured record holding the serial, state, and optional attributes (product, model, device, transport_id) of one connected device.
- **Device_State**: The connection status reported by ADB for a device, such as `device`, `offline`, `unauthorized`, `recovery`, or `bootloader`.
- **Formatter**: The component of the ADB_Tool that converts Device_Record objects into text or JSON output.
- **Pretty_Printer**: The Formatter function that renders Device_Record objects back into `adb devices -l` style text.
- **Raw_Output**: The text written to standard output by the `adb devices -l` command.
- **Timeout**: The maximum number of seconds the Device_Runner waits for the ADB_Executable to finish.

## Requirements

### Requirement 1: Run ADB and list devices

**User Story:** As a developer, I want to run one command that lists connected Android devices, so that I can see which devices are available without calling adb manually.

#### Acceptance Criteria

1. WHEN the user runs the ADB_Tool, THE Device_Runner SHALL execute `adb devices -l` using the ADB_Executable and wait up to the Timeout for the process to exit.
2. WHEN the ADB_Executable exits with code 0 within the Timeout, THE ADB_Tool SHALL pass the Raw_Output (the captured standard output, decoded as UTF-8) to the Device_Parser.
3. WHEN the Device_Parser returns one or more Device_Record objects, THE ADB_Tool SHALL print them to standard output using the Formatter and exit with code 0.
4. WHEN the Device_Parser returns zero Device_Record objects, THE ADB_Tool SHALL print the message "No devices connected" to standard output and exit with code 0.
5. THE Device_Runner SHALL invoke the ADB_Executable without a shell, passing arguments as a list.
6. IF the ADB_Executable cannot be found, exits with a non-zero code, does not finish within the Timeout, or cannot be launched, THEN THE ADB_Tool SHALL print no device list, pass nothing to the Device_Parser, and report the failure as specified in Requirement 5.

### Requirement 2: Parse adb devices output

**User Story:** As a developer, I want the tool to turn adb output into structured records, so that device data can be displayed and reused reliably.

#### Acceptance Criteria

1. WHEN Raw_Output is provided, THE Device_Parser SHALL ignore any line whose text, after removing leading and trailing whitespace, equals "List of devices attached".
2. WHEN Raw_Output is provided, THE Device_Parser SHALL ignore each line that is empty or contains only whitespace characters, and each line whose first character is `*`.
3. WHEN a device line has two or more whitespace-separated fields, THE Device_Parser SHALL produce one Device_Record whose serial is the first field and whose Device_State is the second field, with both values preserved exactly as written in the line.
4. WHEN a device line contains one or more of the tokens `product:<value>`, `model:<value>`, `device:<value>`, or `transport_id:<value>` after the Device_State field, THE Device_Parser SHALL store each value, being the text after the first colon up to the next whitespace, in the Device_Record field of the same name.
5. WHEN a device line omits one or more of the `product:`, `model:`, `device:`, or `transport_id:` attributes, THE Device_Parser SHALL set each omitted Device_Record field to null.
6. IF a non-ignored line has fewer than two whitespace-separated fields, THEN THE Device_Parser SHALL skip the line, produce no Device_Record for it, add one warning that includes the skipped line text to the warnings returned to the caller, and continue parsing the remaining lines.
7. THE Device_Parser SHALL return Device_Record objects in the same order as the device lines in the Raw_Output.
8. THE Device_Parser SHALL accept `\n`, `\r\n`, and a mix of both as line endings, and SHALL NOT include any `\r` character in any Device_Record field value.
9. WHEN Raw_Output contains no device lines, THE Device_Parser SHALL return an empty list of Device_Record objects.
10. WHEN a device line contains an attribute token other than `product:`, `model:`, `device:`, or `transport_id:`, THE Device_Parser SHALL ignore that token and still produce the Device_Record from the remaining fields.

### Requirement 3: Format and print device records

**User Story:** As a developer, I want to read device data as a table or as JSON, so that I can inspect it manually or feed it to other tools.

#### Acceptance Criteria

1. WHEN one or more Device_Record objects are listed and the `--json` option is not specified, THE Formatter SHALL render a text table with a header row containing the columns SERIAL, STATE, MODEL, PRODUCT, DEVICE, and TRANSPORT_ID in that order, followed by one row per Device_Record in the same order as the input list.
2. WHEN the Formatter renders a text table, THE Formatter SHALL separate adjacent columns with at least 2 spaces and SHALL display each null attribute value as a single hyphen character (`-`).
3. WHERE the `--json` option is specified, THE Formatter SHALL render Device_Record objects as a JSON array containing one object per Device_Record in the same order as the input list, where each object has the keys serial, state, product, model, device, and transport_id.
4. WHERE the `--json` option is specified and no devices are connected, THE Formatter SHALL render the empty JSON array `[]` as the only output on standard output and THE ADB_Tool SHALL exit with code 0.
5. WHERE the `--json` option is specified, THE Formatter SHALL render each null attribute value as JSON null and SHALL include all six keys in every object.
6. THE Pretty_Printer SHALL render a list of Device_Record objects as `adb devices -l` style text consisting of the header line "List of devices attached", followed by one line per Device_Record in input order. Each line SHALL contain the serial, the Device_State, and then each non-null attribute as `product:<value>`, `model:<value>`, `device:<value>`, `transport_id:<value>` in that order, with fields separated by single spaces, and null attributes omitted. The text SHALL be accepted by the Device_Parser.
7. FOR ALL valid lists of Device_Record objects, parsing the Pretty_Printer output SHALL produce a list equal to the original list (round-trip property), where a valid list contains 0 to 1,000 Device_Record objects, each with a non-empty serial and Device_State, and each attribute either null or a non-empty string, and none of these strings contains whitespace.
8. FOR ALL valid lists of Device_Record objects (as defined in criterion 7), parsing the JSON output and converting it back to Device_Record objects SHALL produce a list equal to the original list (round-trip property).

### Requirement 4: Filter devices

**User Story:** As a developer, I want to filter the device list by state, so that I can see only the devices that are ready to use.

#### Acceptance Criteria

1. WHERE the `--state <value>` option is specified, THE ADB_Tool SHALL output only Device_Record objects whose Device_State equals the given value using a case-sensitive exact string comparison, preserving the original order of the records.
2. WHERE the `--serial <value>` option is specified, THE ADB_Tool SHALL output only Device_Record objects whose serial equals the given value using a case-sensitive exact string comparison, preserving the original order of the records.
3. WHERE both `--state` and `--serial` options are specified, THE ADB_Tool SHALL output only Device_Record objects whose Device_State equals the `--state` value and whose serial equals the `--serial` value.
4. WHEN a filter matches no Device_Record, THE ADB_Tool SHALL print the message "No matching devices" and exit with code 0.
5. WHERE the `--json` option and a filter option are both specified and the filter matches no Device_Record, THE ADB_Tool SHALL render an empty JSON array instead of printing "No matching devices" and exit with code 0.
6. IF the `--state` or `--serial` value is an empty string, THEN THE ADB_Tool SHALL print a usage error to standard error and exit with code 2.
7. FOR ALL lists of Device_Record objects and all filters, the filtered list SHALL be a subsequence of the original list and SHALL contain no more records than the original list (metamorphic property).

### Requirement 5: Handle ADB errors

**User Story:** As a developer, I want clear error messages when adb is missing or fails, so that I can fix the problem quickly.

#### Acceptance Criteria

1. IF the ADB_Executable is not found, THEN THE ADB_Tool SHALL print an error message containing the path or name of the missing executable, produce no device output on standard output, and exit with code 2.
2. IF the ADB_Executable exits with a non-zero code, THEN THE ADB_Tool SHALL print an error message containing the numeric exit code and the full standard error text from the ADB_Executable, produce no device output on standard output, and exit with code 3.
3. IF the ADB_Executable does not finish within the Timeout, THEN THE Device_Runner SHALL terminate the subprocess, and THE ADB_Tool SHALL print an error message stating that the Timeout was exceeded and including the Timeout value in seconds, produce no device output on standard output, and exit with code 4.
4. WHEN THE ADB_Tool prints any error message described in this requirement, THE ADB_Tool SHALL write the message to standard error and write nothing from that message to standard output.
5. IF the ADB_Executable cannot be launched because of a permission error, THEN THE ADB_Tool SHALL print an error message containing the executable path and the operating system permission error text, produce no device output on standard output, and exit with code 2.
6. IF the ADB_Executable cannot be launched because of an operating system error other than not-found or permission denied, THEN THE ADB_Tool SHALL print an error message containing the executable path and the operating system error text, and exit with code 2.

### Requirement 6: Configure the tool from the command line

**User Story:** As a developer, I want command-line options for the adb path and timeout, so that I can use the tool in different environments.

#### Acceptance Criteria

1. WHERE the `--adb-path <path>` option is specified, THE Device_Runner SHALL use the given path as the ADB_Executable.
2. WHERE the `--adb-path` option is omitted, THE Device_Runner SHALL locate the ADB_Executable named `adb` through the system PATH.
3. WHERE the `--timeout <seconds>` option is specified with a decimal number greater than 0 and at most 3600, THE Device_Runner SHALL use the given number of seconds as the Timeout.
4. WHERE the `--timeout` option is omitted, THE Device_Runner SHALL use a Timeout of 10 seconds.
5. IF the `--timeout` value is missing, non-numeric, zero, negative, not finite, or greater than 3600, THEN THE ADB_Tool SHALL print a usage error message identifying the invalid `--timeout` value to standard error, SHALL NOT run the ADB_Executable, and SHALL exit with code 2.
6. IF the `--adb-path` option is specified without a value or with an empty value, THEN THE ADB_Tool SHALL print a usage error message identifying the missing `--adb-path` value to standard error, SHALL NOT run the ADB_Executable, and SHALL exit with code 2.
7. WHEN the user specifies the `--help` option, THE ADB_Tool SHALL print usage text to standard output that lists `--adb-path`, `--timeout`, `--json`, `--state`, `--serial`, and `--help` with a one-line description and the default value for each option where one exists, SHALL NOT run the ADB_Executable, and SHALL exit with code 0.

### Requirement 7: Provide a reusable Python API

**User Story:** As a developer, I want to import the tool's functions in my own Python code, so that I can reuse device listing in other scripts.

#### Acceptance Criteria

1. WHEN a caller invokes the ADB_Tool device-listing function, THE ADB_Tool SHALL run the Device_Runner, pass its Raw_Output to the Device_Parser, and return a list of Device_Record objects in the same order as the device lines in the Raw_Output.
2. WHEN a caller invokes the Device_Parser function with a Raw_Output string, THE ADB_Tool SHALL return a list of Device_Record objects in the same order as the device lines in the Raw_Output, without running any subprocess.
3. IF the Raw_Output string passed to the Device_Parser function contains no device lines (including an empty string), THEN THE ADB_Tool SHALL return an empty list and raise no exception.
4. IF the Device_Runner fails (adb executable not found, adb exits with a non-zero status, or adb does not finish within the Device_Runner's timeout), THEN THE ADB_Tool device-listing function SHALL raise an exception that identifies the failure cause and SHALL NOT return a partial list.
5. THE ADB_Tool SHALL run on Python 3.8 or later and SHALL import only modules from the Python standard library.
6. WHEN the ADB_Tool module is imported, THE ADB_Tool SHALL execute zero subprocesses and write zero bytes to standard output and standard error.
