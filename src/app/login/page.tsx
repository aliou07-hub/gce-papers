import { AuthForm } from "@/components/app/AuthForm";

export const metadata = { title: "Log in — GCE Papers" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 justify-center px-4 py-6">
      <AuthForm mode="login" />
    </main>
  );
}
