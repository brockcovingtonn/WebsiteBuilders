import { redirect } from "next/navigation";
import { login } from "@/app/auth-actions";
import { AuthForm, AuthPage } from "@/components/auth-form";
import { currentUser, hasUsers } from "@/lib/auth";

export const metadata = { title: "Sign in" };

export default async function Login() {
  if (await currentUser()) redirect("/");
  if (!(await hasUsers())) redirect("/setup");
  return (
    <AuthPage title="Sign in">
      <AuthForm
        action={login}
        submit="Sign in"
        fields={[
          { name: "email", label: "Email", type: "email", autoComplete: "username" },
          { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
        ]}
      />
    </AuthPage>
  );
}
