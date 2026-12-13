"use client";

import { IconHeart, IconHeartFilled } from "@tabler/icons-react";
import Link from "next/link";
import { useAuth } from "@/app/providers/AuthProvider";

export default function FavoriteControl({ title, favorite = false, pending = false, onToggle, compact = false, className = "" }: {
  title: string;
  favorite?: boolean;
  pending?: boolean;
  onToggle?: () => void;
  compact?: boolean;
  className?: string;
}) {
  const { user } = useAuth();
  const action = favorite ? "Убрать из избранного" : "В избранное";
  const Icon = favorite ? IconHeartFilled : IconHeart;
  const classes = `${compact ? "icon-button" : "secondary-link"} ${className}`;

  if (!user) return (
    <Link href="/auth/login" className={classes}
      aria-label={compact ? `Войти для сохранения: ${title}` : undefined}
      title={compact ? "Войти для сохранения" : undefined}>
      <IconHeart size={20} aria-hidden="true" />
      {!compact && "Войти для сохранения"}
    </Link>
  );

  return (
    <button type="button" className={classes} disabled={pending}
      data-favorite={favorite}
      aria-label={compact ? `${action}: ${title}` : undefined}
      title={compact ? action : undefined}
      onClick={onToggle}>
      <Icon size={20} aria-hidden="true" />
      {!compact && (pending ? "Сохраняем…" : action)}
    </button>
  );
}
