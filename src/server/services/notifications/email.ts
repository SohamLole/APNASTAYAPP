import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { getEnv } from "@/server/config/env";

export interface EmailDelivery {
  sendActivation(to: string, token: string, context?: "partner" | "invitation"): Promise<void>;
}

export function emailDelivery(): EmailDelivery {
  const env = getEnv();
  return {
    async sendActivation(to, token, context = "invitation") {
      // Fragment avoids sending activation secrets in request URLs or access logs.
      const url = new URL("/activate", env.APP_URL);
      url.hash = `token=${token}`;
      const text = `${context === "partner" ? "Verify your APNASTAY Partner account" : "You have been invited to APNASTAY"}. Set your own password and verify your email using this single-use link within 24 hours:\n\n${url}\n\nIf you did not request this, ignore this email.`;
      if (env.EMAIL_PROVIDER === "development") {
        if (process.env.NODE_ENV === "production")
          throw new Error("Development email is forbidden in production.");
        const directory = path.join(process.cwd(), ".local", "mail");
        await mkdir(directory, { recursive: true });
        await writeFile(
          path.join(directory, `${randomUUID()}.json`),
          JSON.stringify(
            { to, subject: context === "partner" ? "Verify your APNASTAY Partner account" : "Your APNASTAY invitation", text },
            null,
            2,
          ),
          { mode: 0o600, flag: "wx" },
        );
        return;
      }
      const transport = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        requireTLS: true,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
        connectionTimeout: 10000,
        socketTimeout: 10000,
      });
      await transport.sendMail({
        from: env.EMAIL_FROM,
        to,
        subject: context === "partner" ? "Verify your APNASTAY Partner account" : "Your APNASTAY invitation",
        text,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    },
  };
}
