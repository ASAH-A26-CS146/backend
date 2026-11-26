import { z } from 'zod';

const XSS_PATTERN = /<\s*\/?\s*(script|iframe|object|embed|svg|style)\b|on\w+\s*=|javascript:/i;

export function containsXssPayload(value: string): boolean {
  return XSS_PATTERN.test(value);
}

export function safeString(fieldName: string, minLength = 1, maxLength = 500) {
  return z
    .string({
      required_error: `${fieldName} wajib diisi`,
      invalid_type_error: `${fieldName} harus berupa teks`,
    })
    .trim()
    .min(minLength, `${fieldName} tidak boleh kosong`)
    .max(maxLength, `${fieldName} maksimal ${maxLength} karakter`)
    .refine((val) => !containsXssPayload(val), {
      message: `${fieldName} mengandung karakter atau skrip berbahaya yang tidak diizinkan`,
    });
}

export function safeUrl(fieldName: string) {
  return z
    .string({
      required_error: `${fieldName} wajib diisi`,
      invalid_type_error: `${fieldName} harus berupa teks URL`,
    })
    .trim()
    .url(`${fieldName} harus berupa URL yang valid`)
    .refine((val) => !containsXssPayload(val), {
      message: `${fieldName} mengandung karakter berbahaya yang tidak diizinkan`,
    });
}

export function nonNegativeInt(fieldName: string) {
  return z
    .number({
      required_error: `${fieldName} wajib diisi`,
      invalid_type_error: `${fieldName} harus berupa angka`,
    })
    .int(`${fieldName} harus berupa bilangan bulat`)
    .min(0, `${fieldName} tidak boleh bernilai negatif`);
}

export function positiveInt(fieldName: string) {
  return z
    .number({
      required_error: `${fieldName} wajib diisi`,
      invalid_type_error: `${fieldName} harus berupa angka`,
    })
    .int(`${fieldName} harus berupa bilangan bulat`)
    .min(1, `${fieldName} harus lebih besar dari 0`);
}

export const statusToggleSchema = z.object({
  isActive: z.boolean({
    required_error: 'isActive wajib diisi',
    invalid_type_error: 'isActive harus berupa boolean',
  }),
});
