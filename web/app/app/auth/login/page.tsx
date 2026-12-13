"use client";

import FormError from "@/app/ui/FormError";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";

import { useAuth } from "@/app/providers/AuthProvider";

export default function LoginPage() {
	const router = useRouter();
	const { login } = useAuth();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [pending, setPending] = useState(false);

	async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending) return;

		const emailField = event.currentTarget.querySelector<HTMLInputElement>("#login-email");
		if (!email.trim() || emailField?.validity.typeMismatch) {
			setError("Введите корректный email.");
			return;
		}

		if (password.length < 8) {
			setError("Пароль должен содержать не менее 8 символов.");
			return;
		}

		setError("");
		setPending(true);
		try {
			await login(email, password);
			router.push("/quests");
		} catch (error) {
			setError(error instanceof Error ? error.message : "Не удалось войти. Попробуйте ещё раз.");
		} finally {
			setPending(false);
		}
	}

	return (
		<main className="auth-page">
			<section className="auth-panel">
				<h1>Вход в QuestCity</h1>

				<form className="auth-form" onSubmit={handleSubmit} noValidate>
					<div className="form-field">
						<label htmlFor="login-email">Email</label>
						<input
							id="login-email"
							name="email"
							type="email"
							autoComplete="email"
							value={email}
							onChange={(event) => setEmail(event.target.value)}
							required
						/>
					</div>
					<div className="form-field">
						<label htmlFor="login-password">Пароль</label>
						<input
							id="login-password"
							name="password"
							type="password"
							autoComplete="current-password"
							minLength={8}
							value={password}
							onChange={(event) => setPassword(event.target.value)}
							required
						/>
					</div>
					{error && (
						<FormError>{error}</FormError>
					)}
					<button className="primary-button" type="submit" disabled={pending}>
						{pending ? "Входим…" : "Войти"}
					</button>
				</form>

				<p className="auth-switch">
					Впервые в QuestCity? <Link href="/auth/register">Создать профиль</Link>
				</p>
			</section>
		</main>
	);
}
