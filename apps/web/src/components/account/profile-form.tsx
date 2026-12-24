"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowRight, ImagePlus } from "lucide-react";
import { saveProfile, type ProfileFormState } from "@/app/(account)/profile-actions";
import {
  avatars,
  AVATAR_MAX_BYTES,
  avatarMimeTypes,
  languages,
  skills,
  type ProfileInput,
  type ProfileView,
} from "@/config/profile";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { Button, ButtonLink } from "@/components/ui/primitives";

export function ProfileForm({ profile }: { profile?: ProfileView }) {
  const [username, setUsername] = useState(profile?.username ?? "");
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [avatar, setAvatar] = useState<ProfileInput["avatar"]>(profile?.avatar ?? "robot");
  const [language, setLanguage] = useState<string>(profile?.language ?? "");
  const [file, setFile] = useState<File | null>(null);
  const selectedFile = useRef<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState("");
  const [dismissedAvatarError, setDismissedAvatarError] = useState<ProfileFormState | null>(null);
  const existingImage = profile?.avatarFile ? `/api/avatar/${profile.avatarFile}` : null;

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const [state, action, pending] = useActionState<ProfileFormState, FormData>(
    async (previous, formData) => {
      if (formData.get("avatar") === "custom" && selectedFile.current) {
        formData.set("avatarUpload", selectedFile.current);
      }
      return saveProfile(previous, formData);
    },
    {},
  );
  const errors = state.errors ?? {};
  const avatarError = state !== dismissedAvatarError ? errors.avatar?.[0] : undefined;

  function chooseAvatar(value: ProfileInput["avatar"]) {
    setAvatar(value);
    selectedFile.current = null;
    setFile(null);
    setPreview(null);
    setFileError("");
    setDismissedAvatarError(state);
  }

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0] ?? null;
    selectedFile.current = null;
    setFileError("");
    setDismissedAvatarError(state);
    setFile(null);
    setPreview(null);
    if (!selected) return;
    if (selected.size === 0) setFileError("Choose a valid image file.");
    else if (selected.size > AVATAR_MAX_BYTES) setFileError("Your image must be 5 MB or smaller.");
    else if (selected.type && !avatarMimeTypes.includes(selected.type))
      setFileError("Choose a JPEG, PNG or WebP image.");
    else {
      selectedFile.current = selected;
      setFile(selected);
      setPreview(URL.createObjectURL(selected));
      return;
    }
    event.currentTarget.value = "";
  }

  function fieldError(field: keyof ProfileInput) {
    return (
      errors[field] && (
        <p className="form-error" id={`${field}-error`} role="alert">
          {errors[field]?.[0]}
        </p>
      )
    );
  }

  return (
    <form className="account-form" action={action}>
      <div className="form-field">
        <label htmlFor="username">Username</label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          required
          minLength={3}
          maxLength={20}
          pattern="[a-zA-Z0-9_]{3,20}"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          aria-invalid={Boolean(errors.username)}
          aria-describedby={errors.username ? "username-hint username-error" : "username-hint"}
        />
        <p className="form-hint" id="username-hint">
          3–20 letters, numbers or underscores. Saved in lowercase.
        </p>
        {fieldError("username")}
      </div>
      <div className="form-field">
        <label htmlFor="displayName">Display name</label>
        <input
          id="displayName"
          name="displayName"
          required
          maxLength={40}
          autoComplete="nickname"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          aria-invalid={Boolean(errors.displayName)}
          aria-describedby={errors.displayName ? "displayName-error" : undefined}
        />
        {fieldError("displayName")}
      </div>
      <fieldset
        className="form-field"
        aria-describedby={fileError || avatarError ? "avatar-error" : undefined}
        disabled={pending}
      >
        <legend>Avatar</legend>
        <div className="avatar-options">
          {(Object.keys(avatars) as ProfileInput["avatar"][]).map((value) => (
            <label className="avatar-option" key={value}>
              <input
                type="radio"
                name="avatar"
                value={value}
                checked={avatar === value}
                onChange={() => chooseAvatar(value)}
                required
              />
              {value === "custom" && !preview && !existingImage ? (
                <span className="avatar profile-initials" aria-hidden="true">
                  <ImagePlus size={24} />
                </span>
              ) : (
                <ProfileAvatar
                  avatar={value}
                  displayName={displayName || username}
                  imageSrc={value === "custom" ? (preview ?? existingImage) : null}
                />
              )}
              <span>{avatars[value]}</span>
            </label>
          ))}
        </div>
        {avatar === "custom" && (
          <div className="form-field avatar-upload">
            <label htmlFor="avatar-upload">
              {file || existingImage ? "Replace image" : "Upload image"}
            </label>
            <input
              id="avatar-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={chooseImage}
              aria-invalid={Boolean(fileError || avatarError)}
              aria-describedby={
                fileError || avatarError ? "avatar-upload-hint avatar-error" : "avatar-upload-hint"
              }
            />
            <p id="avatar-upload-hint" className="form-hint">
              JPEG, PNG or WebP, up to 5 MB. Images are cropped to a square when saved.
            </p>
            {file && <p className="form-hint avatar-filename">Selected image · {file.name}</p>}
            {(file || existingImage) && (
              <Button variant="quiet" onClick={() => chooseAvatar("initials")}>
                Remove custom image
              </Button>
            )}
          </div>
        )}
        {(fileError || avatarError) && (
          <p className="form-error" id="avatar-error" role="alert">
            {fileError || avatarError}
          </p>
        )}
      </fieldset>
      <div className="form-field">
        <label htmlFor="language">Preferred language</label>
        <select
          id="language"
          name="language"
          required
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          aria-invalid={Boolean(errors.language)}
          aria-describedby={errors.language ? "language-error" : undefined}
        >
          <option value="" disabled>
            Choose a language
          </option>
          {Object.entries(languages).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {fieldError("language")}
      </div>
      <div className="skill-readonly">
        <span>Provisional skill classification</span>
        <strong>{skills[profile?.skillClassification ?? "unranked"]}</strong>
        <p className="form-hint">
          First Commit determines your provisional skill classification through an optional
          placement assessment.
        </p>
      </div>
      {state.message && (
        <p className="form-error" role="alert">
          {state.message}
        </p>
      )}
      {pending && file && avatar === "custom" && (
        <div className="avatar-progress" role="status">
          <progress aria-label="Uploading avatar" />
          <p className="form-hint">Uploading your avatar and saving your profile…</p>
        </div>
      )}
      <Button type="submit" loading={pending} disabled={Boolean(fileError && avatar === "custom")}>
        {pending ? "Saving…" : profile ? "Save changes" : "Enter dashboard"}
        {!pending && <ArrowRight />}
      </Button>
      {profile && (
        <ButtonLink variant="secondary" href="/dashboard">
          Cancel
        </ButtonLink>
      )}
    </form>
  );
}
