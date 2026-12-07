"use client";

import { useState } from "react";
import { IconEye, IconEyeOff } from "@/components/Icons";

export function PasswordField() {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor="password">Mot de passe</label>
      <span className="pw">
        <input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"} aria-pressed={show}>
          {show ? <IconEyeOff /> : <IconEye />}
        </button>
      </span>
    </div>
  );
}
