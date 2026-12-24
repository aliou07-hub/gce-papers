import { AuthForm } from "@/components/app/AuthForm";

export const metadata = { title: "Sign up — GCE Papers" };

export default function SignupPage() {
  return (
    <main className="flex flex-1 justify-center px-4 py-6">
      <AuthForm mode="signup" />
    </main>
  );
}
