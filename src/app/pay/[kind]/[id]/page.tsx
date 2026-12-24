import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app/AppHeader";
import { PaymentReturn } from "@/components/app/PaymentReturn";

export const metadata = { title: "Your payment — GCE Papers" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where the payment page sends the student back. Nothing in the address is
 * trusted (Fapshi may add its own status there): the result shown is the one
 * our server got from Fapshi, and only for the student's own payment.
 */
export default async function PaymentReturnPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if ((kind !== "purchase" && kind !== "subscription") || !UUID.test(id)) notFound();
  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <PaymentReturn kind={kind} id={id} />
        </div>
      </main>
    </>
  );
}
