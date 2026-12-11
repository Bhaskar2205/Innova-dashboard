import { PortalLogin } from "@/components/portal-login";
import { StaffLoginForm } from "./login-form";

export default function StaffLoginPage() {
  return (
    <PortalLogin label="Staff portal" hint="स्टाफ़ पोर्टल · Sign in with your name and PIN">
      <StaffLoginForm />
    </PortalLogin>
  );
}
