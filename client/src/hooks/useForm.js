import { useState } from "react";
export function useForm(initialValues, validate = () => ({})) {
  const [values, setValues] = useState(initialValues),
    [errors, setErrors] = useState({}),
    [submitting, setSubmitting] = useState(false);
  const setField = (key, value) => setValues((old) => ({ ...old, [key]: value }));
  const handleSubmit = (onValid) => async (event) => {
    event?.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    try {
      await onValid(values);
    } finally {
      setSubmitting(false);
    }
  };
  return { values, errors, submitting, setField, setValues, handleSubmit };
}
