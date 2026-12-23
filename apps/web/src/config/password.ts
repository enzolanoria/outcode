import { z } from "zod";
import { ZxcvbnFactory } from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";
import * as english from "@zxcvbn-ts/language-en";

export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;
const estimator = new ZxcvbnFactory({
  translations: english.translations,
  graphs: common.adjacencyGraphs,
  dictionary: { ...common.dictionary, ...english.dictionary },
  maxLength: PASSWORD_MAX * 2,
});

function passwordLength(password: string) {
  return Array.from(password).length;
}

export const credentialsSchema = z.object({
  email: z.email("Enter a valid email address.").max(254, "Email is too long."),
  password: z
    .string()
    .min(1, "Enter your password.")
    .refine((value) => passwordLength(value) <= PASSWORD_MAX, "Password is too long."),
});

export function assessPassword(password: string, email: string, name = "") {
  const localPart = email.split("@")[0];
  const accountTerms = [email, localPart, localPart.split("+")[0], name, "outcode"]
    .map((value) => value.toLowerCase())
    .filter((value) => value.length >= 3 && value !== "player");
  const count = passwordLength(password);
  const length = count >= PASSWORD_MIN && count <= PASSWORD_MAX;
  const accountSafe = !accountTerms.some((term) => password.toLowerCase().includes(term));
  const score =
    password && count <= PASSWORD_MAX ? estimator.check(password, accountTerms).score : 0;
  const strength = ["Weak", "Weak", "Fair", "Strong", "Very Strong"][score];
  return { length, accountSafe, predictable: score < 3, score, strength };
}

export function registrationPasswordError(
  password: string,
  email: string,
  confirmation: unknown,
  name?: string,
) {
  const count = passwordLength(password);
  if (count < PASSWORD_MIN || count > PASSWORD_MAX) return "Use 15–128 characters.";
  if (password !== confirmation) return "Passwords must match.";
  const assessment = assessPassword(password, email, name);
  if (!assessment.accountSafe)
    return "Avoid your email address, account name, or Outcode in your password.";
  if (assessment.predictable)
    return "Choose a less predictable password, such as several unrelated words.";
  return null;
}
