import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import {
  LIBRARIES,
  LIBRARY_IDS,
  type LibraryId,
} from "@/lib/playground/libraries"
import { session } from "@/lib/playground/session"

export function LibrariesDialog({
  enabled,
  isOpen,
  onOpenChange,
}: {
  enabled: LibraryId[]
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Libraries</DialogTitle>
          <DialogDescription>
            Ready to use in the preview, with no import. Share links include
            them.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-5">
          {LIBRARY_IDS.map((id) => {
            const { name, description, docs } = LIBRARIES[id]
            return (
              <li key={id} className="flex items-start gap-4">
                <div className="mr-auto grid gap-1">
                  <label htmlFor={`library-${id}`} className="font-medium">
                    {name}
                  </label>
                  <p
                    id={`library-${id}-description`}
                    className="text-pretty text-muted-foreground"
                  >
                    {description}{" "}
                    <a
                      href={docs}
                      target="_blank"
                      rel="noopener"
                      aria-label={`${name} docs`}
                      className="rounded-sm underline underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Docs
                    </a>
                  </p>
                </div>
                <Switch
                  id={`library-${id}`}
                  aria-describedby={`library-${id}-description`}
                  checked={enabled.includes(id)}
                  onCheckedChange={(checked) =>
                    session.toggleLibrary(id, checked)
                  }
                />
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
