export interface FieldErrorItem {
  field: string;
  message: string;
}

export class AppError extends Error {
  statusCode: number;
  code: string;
  errors?: FieldErrorItem[];
  details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    options?: { errors?: FieldErrorItem[]; details?: Record<string, unknown> }
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.errors = options?.errors;
    this.details = options?.details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, errors?: FieldErrorItem[]) {
    super(message, 400, 'VALIDATION_ERROR', { errors });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', code = 'UNAUTHORIZED') {
    super(message, 401, code);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action.', code = 'FORBIDDEN') {
    super(message, 403, code);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', code = 'NOT_FOUND') {
    super(message, 404, code);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = 'CONFLICT', details?: Record<string, unknown>) {
    super(message, 409, code, { details });
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many attempts. Please wait a moment and try again.') {
    super(message, 429, 'RATE_LIMITED');
  }
}
