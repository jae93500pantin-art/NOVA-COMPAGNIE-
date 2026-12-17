import { DriverVerification } from "@/components/DriverVerification";
import { requireUser } from "@/lib/session";

export const metadata = {
  title: "Vérification facultative — Nova Compagnie",
  robots: { index: false },
};

export default async function DriverVerificationPage() {
  await requireUser("/compte/verification");

  return (
    <div className="mx-auto max-w-3xl px-5 pb-16 pt-28 lg:px-8 lg:pt-32">
      <DriverVerification />
    </div>
  );
}
