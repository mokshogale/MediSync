import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { logger } from '../config/logger.ts';
import { AppError, NotFoundError } from '../utils/errors.ts';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => unknown | Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Endpoint ${req.method} ${req.path} not found.`));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const correlationId = req.correlationId || '';

  if (err instanceof AppError) {
    const payload: Record<string, unknown> = {
      success: false,
      error: err.message,
      message: err.message,
      code: err.code,
      correlationId,
      ...(err.errors ? { errors: err.errors } : {}),
      ...(err.details ? err.details : {}),
    };
    res.status(err.statusCode).json(payload);
    return;
  }

  // Handle malformed JSON from express.json()
  if (
    err instanceof SyntaxError &&
    typeof (err as { status?: number }).status === 'number' &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      success: false,
      error: 'Malformed JSON request body.',
      message: 'Malformed JSON request body.',
      code: 'INVALID_JSON',
      correlationId,
    });
    return;
  }

  const errMsg = err instanceof Error ? err.message : 'Unknown error';
  logger.error('Unhandled server error', {
    correlationId,
    method: req.method,
    path: req.path,
    errorMessage: errMsg,
  });

  res.status(500).json({
    success: false,
    error: 'An unexpected internal error occurred. Please retry or quote the correlation ID.',
    message: 'An unexpected internal error occurred. Please retry or quote the correlation ID.',
    code: 'SERVER_ERROR',
    correlationId,
  });
}
