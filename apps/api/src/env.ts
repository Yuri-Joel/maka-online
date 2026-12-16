import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4100),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET tem de ter pelo menos 32 caracteres"),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  /** presença e notificações entre processos; sem ela fica tudo em memória (um só processo) */
  REDIS_URL: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  /** avaliações do jogo por email (Resend): sem chave, ficam só no registo */
  RESEND_API_KEY: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  FEEDBACK_EMAIL_TO: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  /** remetente verificado no Resend; o de teste só entrega no email da própria conta do Resend */
  FEEDBACK_EMAIL_FROM: z.string().default("Maka Online <onboarding@resend.dev>"),
  COOKIE_DOMAIN: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    console.error("Variáveis de ambiente inválidas:", z.prettifyError(parsed.error));
    process.exit(1);
  }
  return parsed.data;
}
