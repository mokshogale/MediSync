# MediSync — Error Handling Standard

## Consistent Error Envelope
All API errors flow through `AppError` subclasses and the centralized `errorHandler` middleware in `backend/middlewares/errorHandler.ts`:

```json
{
  "success": false,
  "error": "Human-readable safe error message",
  "message": "Human-readable safe error message",
  "code": "MACHINE_READABLE_CODE",
  "correlationId": "uuid",
  "errors": [
    { "field": "email", "message": "Valid email is required" }
  ]
}
```

> Note: Both `error` and `message` are included so the existing frontend (`src/lib/api.ts`, reading `parsed.error`) and standard REST clients (reading `parsed.message`) remain 100% compatible.

## Standard HTTP Status & Error Codes
| HTTP Status | Code(s) | Meaning |
|---|---|---|
| `400` | `VALIDATION_ERROR`, `INVALID_STATUS`, `INVALID_RESET_TOKEN`, `AMENDMENT_REASON_REQUIRED`, `DOCTOR_UNAVAILABLE`, `INVALID_JSON` | Invalid payload, missing required field, or invalid state transition |
| `401` | `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `SESSION_INVALID`, `SESSION_EXPIRED` | Missing, invalid, expired, or revoked authentication |
| `403` | `FORBIDDEN`, `NOT_RELEASED` | Authenticated user lacks role, tenant, or object-level permission |
| `404` | `NOT_FOUND` | Requested entity or unknown API route does not exist within tenant |
| `409` | `SLOT_CONFLICT`, `DUPLICATE_EMAIL`, `POSSIBLE_DUPLICATE`, `CONFLICT` | Concurrency/uniqueness conflict (slot claimed, duplicate patient/email) |
| `429` | `RATE_LIMITED` | Rate limit threshold exceeded |
| `500` | `SERVER_ERROR`, `PDF_ERROR` | Unexpected internal or document-rendering error (never leaks stack traces) |

## Centralized Middleware Rules
1. Route controllers wrap async handlers with `asyncHandler` (or Express error forwarding) so synchronous or asynchronous throws never bypass `errorHandler`.
2. Malformed JSON payloads (`SyntaxError` from `express.json`) are caught and returned as `400 INVALID_JSON`.
3. Unknown `/api/*` paths hit `notFoundHandler` and return JSON `404 NOT_FOUND` instead of HTML.
4. Production `500` responses log structured error metadata + `correlationId` server-side and return only a generic safe message to the client.
