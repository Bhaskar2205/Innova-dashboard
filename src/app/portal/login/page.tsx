import { PortalLogin } from "@/components/portal-login";
import { robotCheckKey } from "@/lib/recaptcha";
import { ClientLoginForm } from "./login-form";

export default function ClientLoginPage() {
  return (
    <PortalLogin label="Client portal" hint="Follow your orders and samples, and send new requests">
      <ClientLoginForm siteKey={robotCheckKey()} />
    </PortalLogin>
  );
}
