import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().default(3000),
    DATABASE_URL: z.string().min(1),
    CORS_ORIGINS: z.string().default("http://localhost:4200"),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    SWAGGER_ENABLED: bool.default("true"),

    JWT_ACCESS_SECRET: z
      .string()
      .min(32, "JWT_ACCESS_SECRET must be >= 32 chars"),
    JWT_ACCESS_TTL: z.string().default("15m"),
    REFRESH_TTL_DAYS: z.coerce.number().int().min(1).default(30),
    COOKIE_SECURE: bool.default("false"),

    STORAGE_DIR: z.string().default("./storage"),

    MPESA_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
    MPESA_CONSUMER_KEY: z.string().min(1),
    MPESA_CONSUMER_SECRET: z.string().min(1),
    MPESA_SHORTCODE: z.string().min(1),
    MPESA_PASSKEY: z.string().min(1),
    MPESA_CALLBACK_BASE_URL: z.string().url(),
    MPESA_CALLBACK_SECRET: z
      .string()
      .min(32, "MPESA_CALLBACK_SECRET must be >= 32 chars"),
    MPESA_CALLBACK_IPS: z.string().default(""),

    // M-Pesa B2C configuration
    MPESA_B2C_ENABLED: bool.default("false"),
    MPESA_B2C_INITIATOR_NAME: z.string().min(1).optional(),
    MPESA_B2C_SECURITY_CREDENTIAL: z.string().min(1).optional(),
    MPESA_B2C_SHORTCODE: z.string().min(1).optional(),
    MPESA_B2C_COMMAND_ID: z
      .enum(["BusinessPayment", "SalaryPayment", "PromotionPayment"])
      .default("BusinessPayment"),

    PLATFORM_COMMISSION_PERCENT: z.coerce.number().min(0).max(100).default(15),
    DEFAULT_PHOTO_PRICE_KES: z.coerce.number().int().min(1).default(150),

    SUPER_ADMIN_EMAIL: z.string().email().optional(),
    SUPER_ADMIN_PASSWORD: z.string().min(12).optional(),
  })
  .superRefine((env, ctx) => {
    if (!env.MPESA_B2C_ENABLED) return;

    const requiredFields = [
      "MPESA_B2C_INITIATOR_NAME",
      "MPESA_B2C_SECURITY_CREDENTIAL",
      "MPESA_B2C_SHORTCODE",
    ] as const;

    for (const field of requiredFields) {
      if (!env[field]?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: `${field} is required when MPESA_B2C_ENABLED=true`,
        });
      }
    }

    if (!env.MPESA_CALLBACK_BASE_URL.startsWith("https://")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["MPESA_CALLBACK_BASE_URL"],
        message: "B2C callbacks require a public HTTPS URL",
      });
    }
  });

export type Env = z.infer<typeof schema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = schema.safeParse(config);

  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");

    throw new Error(`Invalid environment configuration: ${msg}`);
  }

  return parsed.data;
}
