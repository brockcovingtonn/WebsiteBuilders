import { redirect } from "next/navigation";
import { connection } from "next/server";
import { setup } from "@/app/auth-actions";
import { AuthForm, AuthPage } from "@/components/auth-form";
import { hasUsers } from "@/lib/auth";

export const metadata = { title: "Set up" };

export default async function Setup() {
  await connection();
  if (await hasUsers()) redirect("/login");
  return (
    <AuthPage title="Create the first account" intro="You can invite your partner once you're in.">
      <AuthForm
        action={setup}
        submit="Create account"
        fields={[
          ...(process.env.SETUP_CODE ? [{ name: "code", label: "Setup code", hint: "The SETUP_CODE value from your server settings." }] : []),
          { name: "name", label: "Your name", autoComplete: "name" },
          { name: "email", label: "Email", type: "email", autoComplete: "username" },
          { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters." },
        ]}
      />
    </AuthPage>
  );
}
