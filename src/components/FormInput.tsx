import type { ComponentProps } from 'react'
import type { Control, FieldPath, FieldValues } from 'react-hook-form'
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'

/** Campo de texto de un Form de shadcn (react-hook-form), con su etiqueta y mensaje de error. */
export default function FormInput<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  ...input
}: { control: Control<T>; name: FieldPath<T>; label: string; description?: string; className?: string } & Omit<ComponentProps<'input'>, 'name'>) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input {...input} {...field} value={field.value ?? ''} />
          </FormControl>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}
