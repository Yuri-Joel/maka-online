import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(2567),
  JWT_SECRET: z.string().min(32, "JWT_SECRET tem de ter pelo menos 32 caracteres"),
});
export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;
export function env(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Variáveis de ambiente inválidas: ${z.prettifyError(parsed.error)}`);
  }
  return (cached = parsed.data);
}
