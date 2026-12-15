import { AuthForm } from "@/components/app/AuthForm";
import { safeNext } from "@/lib/safeNext";

export const metadata = { title: "Log in — GCE Papers" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <AuthForm mode="login" next={next} />
    </main>
  );
}
