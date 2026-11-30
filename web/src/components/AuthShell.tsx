import type { FormEvent, ReactNode } from "react";
import { Brand } from "./Brand";
import { ThemeButton } from "./ThemeButton";

/** The signed-out pages' frame: a centred card holding the form, with the theme button. */
export function AuthShell({ onSubmit, children }: {
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  return (
    <div className="center auth">
      <ThemeButton />
      <form className="card login" onSubmit={onSubmit}>
        <div className="auth-brand"><Brand size={30} /></div>
        {children}
      </form>
    </div>
  );
}
