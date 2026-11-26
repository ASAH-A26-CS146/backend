import { Response } from 'express';

export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
}

export type ApiResponseEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export function sendSuccess<T>(
  res: Response,
  data: T,
  message: string,
  statusCode = 200,
): Response<ApiSuccessEnvelope<T>> {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  message: string,
): Response<ApiErrorEnvelope> {
  return res.status(statusCode).json({
    success: false,
    message,
  });
}
