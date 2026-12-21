import { PortalLogin } from "@/components/portal-login";
import { robotCheckKey } from "@/lib/recaptcha";
import { StaffLoginForm } from "./login-form";

export default function StaffLoginPage() {
  return (
    <PortalLogin label="Staff portal" hint="स्टाफ़ पोर्टल · Sign in with your name and PIN">
      <StaffLoginForm siteKey={robotCheckKey()} />
    </PortalLogin>
  );
}
