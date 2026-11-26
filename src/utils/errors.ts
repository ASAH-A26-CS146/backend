export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(statusCode: number, message: string, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function badRequest(message = 'Format permintaan tidak valid.'): AppError {
  return new AppError(400, message);
}

export function unauthorized(message = 'Sesi tidak valid atau Anda belum masuk.'): AppError {
  return new AppError(401, message);
}

export function notFound(message = 'Data atau endpoint yang diminta tidak ditemukan.'): AppError {
  return new AppError(404, message);
}

export function conflict(message = 'Data sudah ada atau terjadi konflik unik.'): AppError {
  return new AppError(409, message);
}

export function payloadTooLarge(
  message = 'Ukuran file melebihi batas maksimal 5MB.',
): AppError {
  return new AppError(413, message);
}

export function unsupportedMediaType(
  message = 'Tipe media atau header Content-Type tidak didukung.',
): AppError {
  return new AppError(415, message);
}

export function unprocessableEntity(
  message = 'Data yang dikirim tidak memenuhi aturan validasi.',
): AppError {
  return new AppError(422, message);
}

export function badGateway(
  message = 'Asisten AI sedang sibuk memproses permintaan, silakan coba beberapa saat lagi.',
): AppError {
  return new AppError(502, message);
}

export function serviceUnavailable(
  message = 'Layanan sedang tidak tersedia sementara waktu.',
): AppError {
  return new AppError(503, message);
}

export function gatewayTimeout(
  message = 'Permintaan ke layanan AI melebihi batas waktu tunggu, silakan coba lagi.',
): AppError {
  return new AppError(504, message);
}
