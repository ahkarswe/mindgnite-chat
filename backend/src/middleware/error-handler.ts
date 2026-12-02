import { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly publicMessage: string
  ) {
    super(publicMessage);
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: err.publicMessage,
      requestId: req.requestId,
    });
    return;
  }

  // Handle Express JSON parse / payload-too-large errors safely
  if (typeof err === 'object' && err !== null && 'type' in err) {
    const bodyErr = err as { type?: string; status?: number };
    if (bodyErr.type === 'entity.too.large') {
      res.status(413).json({
        error: 'Request payload is too large.',
        requestId: req.requestId,
      });
      return;
    }
    if (bodyErr.type === 'entity.parse.failed') {
      res.status(400).json({
        error: 'Invalid JSON request body.',
        requestId: req.requestId,
      });
      return;
    }
  }

  const message = err instanceof Error ? err.message : 'Unknown internal error';
  console.error(
    JSON.stringify({
      level: 'error',
      requestId: req.requestId,
      message,
    })
  );

  res.status(500).json({
    error: 'An unexpected error occurred. Please try again later.',
    requestId: req.requestId,
  });
}
