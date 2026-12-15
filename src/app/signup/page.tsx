import { AuthForm } from "@/components/app/AuthForm";
import { safeNext } from "@/lib/safeNext";

export const metadata = { title: "Sign up — GCE Papers" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <AuthForm mode="signup" next={next} />
    </main>
  );
}
