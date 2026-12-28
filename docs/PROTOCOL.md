# Link Core 1 wire protocol

115200 baud, 8 data bits, no parity, one stop bit. USB serial, ASCII lines terminated with LF. CR characters are ignored by firmware. An opening serial connection typically resets the UNO R3; wait approximately two seconds before sending.

Requests: L1 ID COMMAND [ARG]
Responses: L1 ID OK VALUE or L1 ID ERR REASON

ID is decimal and 1–9 digits. Requests may contain at most 63 bytes before the LF (excluding ignored CR characters). Overlong and non-printable lines are discarded until LF. The firmware checks the version and ID before responding. No unsolicited frames are required. A host must not treat unknown text from another sketch as a verified Link device.

| Request (without ID/prefix) | Success value |
|---|---|
| HELLO | UNO_R3 0.1.0 LED |
| PING | PONG |
| LED.GET | 0 or 1 |
| LED.SET 0 | 0 |
| LED.SET 1 | 1 |

Examples:
```text
L1 1 HELLO
L1 1 OK UNO_R3 0.1.0 LED
L1 2 LED.SET 1
L1 2 OK 1
```

The runtime uses request IDs, bounded pending requests, timeouts and a bounded reply parser. Device identification is capability negotiation, not authentication. No keys, personally identifying data or secrets belong on this protocol. Later revisions will extend the capability set without breaking the LED abstraction.
