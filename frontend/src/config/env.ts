import { z } from "zod";

const EnvSchema = z.object({
  VITE_API_BASE_URL: z.string().default(""),
  VITE_DEFAULT_LOCALE: z.enum(["vi", "en"]).default("vi"),
  VITE_APP_VERSION: z.string().default("2.0.0"),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export const appEnv: AppEnv = EnvSchema.parse({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL ?? "",
  VITE_DEFAULT_LOCALE: import.meta.env.VITE_DEFAULT_LOCALE ?? "vi",
  VITE_APP_VERSION: import.meta.env.VITE_APP_VERSION ?? "2.0.0",
});
