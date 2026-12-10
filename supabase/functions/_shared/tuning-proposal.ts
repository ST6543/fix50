/**
 * Stelt meteen een tuningwijziging voor als de chat een sproeiradvies geeft.
 *
 * De gebruiker ziet dan één knop met de oude en de nieuwe waarde, en bevestigt
 * met één tik. De server schrijft niets zelf: het voorstel gaat als actie mee
 * terug en de app voert hem pas na bevestiging uit.
 */
import type { JetProposal } from './toolbox.ts';

export interface TuningChangeAction {
  type: 'ADD_TUNING_CHANGE';
  data: {
    part: string;
    old_value: string | null;
    new_value: string | null;
    notes: string | null;
  };
}

/** Woorden die een sproeiradvies herkenbaar maken. */
const JET_WORDS = /sproeier|hoofdsproeier|stationairsproeier|jet/i;

/**
 * Geeft het voorstel terug als het antwoord (of de vraag) over de sproeier gaat
 * en er een echte wijziging is. Anders null, zodat er geen loze knop komt.
 */
export function jetTuningProposal(args: {
  answer: string;
  message: string;
  proposal: JetProposal | null;
}): TuningChangeAction | null {
  const { proposal } = args;
  if (!proposal || proposal.newValue === null) return null;
  if (proposal.oldValue === proposal.newValue) return null;
  if (!JET_WORDS.test(args.answer) && !JET_WORDS.test(args.message)) return null;
  const oldText = proposal.oldValue === null ? 'nog niet ingevuld' : proposal.oldValue;
  return {
    type: 'ADD_TUNING_CHANGE',
    data: {
      part: proposal.part,
      old_value: proposal.oldValue,
      new_value: proposal.newValue,
      notes: `Voorgesteld door de diagnose-chat: ${proposal.part.toLowerCase()} ${oldText} → ${proposal.newValue}.`,
    },
  };
}
