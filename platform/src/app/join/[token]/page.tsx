import { join } from "@/app/auth-actions";
import { AuthForm, AuthPage } from "@/components/auth-form";

export const metadata = { title: "Join" };

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AuthPage title="Join your team" intro="Pick a name and password to finish your account.">
      <AuthForm
        action={join.bind(null, token)}
        submit="Create account"
        fields={[
          { name: "name", label: "Your name", autoComplete: "name" },
          { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters." },
        ]}
      />
    </AuthPage>
  );
}
