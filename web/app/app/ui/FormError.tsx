import { IconAlertCircle } from "@tabler/icons-react";
import type { ReactNode } from "react";

export default function FormError({ children, className = "" }: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={`form-error ${className}`} role="alert">
      <IconAlertCircle size={22} aria-hidden="true" />
      {children}
    </p>
  );
}
