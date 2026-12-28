import { zodResolver } from "@hookform/resolvers/zod";
import { PASSWORD_MIN_LENGTH, registerSchema, slugify } from "@minispot/shared";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { AuthLayout } from "./AuthLayout";
import { applyServerErrors } from "./form-errors";
import { useRegister } from "./session";

export function RegisterPage() {
  const registerAccount = useRegister();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm({ resolver: zodResolver(registerSchema) });

  // Preview of the public address. The server makes the final choice
  // (it adds -2 if the name is already taken).
  const slugPreview = slugify(useWatch({ control, name: "organizationName" }) ?? "");

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await registerAccount.mutateAsync(values);
      navigate("/", { replace: true });
    } catch (error) {
      setFormError(
        applyServerErrors(error, setError, ["name", "email", "password", "organizationName"]),
      );
    }
  });

  return (
    <AuthLayout
      title="Create your daycare's account"
      subtitle="Parents book visits online; you confirm them from one calendar."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand-700 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert>{formError}</Alert>}
        <TextField
          label="Daycare name"
          autoComplete="organization"
          hint={slugPreview ? `Your booking page: minispot.ca/${slugPreview}` : undefined}
          error={errors.organizationName?.message}
          {...register("organizationName")}
        />
        <TextField
          label="Your name"
          autoComplete="name"
          error={errors.name?.message}
          {...register("name")}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register("email")}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          error={errors.password?.message}
          {...register("password")}
        />
        <Button type="submit" loading={registerAccount.isPending} className="w-full">
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
