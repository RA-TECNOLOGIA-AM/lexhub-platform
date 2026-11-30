import { v1GenericoModule } from '../v1Generico.ts'
import { NpsContent } from './NpsContent.tsx'
import { npsFilters } from './nps.ts'

// O NPS dos escritórios (banco legado: NG e LA, mesmo cálculo da v1): de onde vêm os dados, como mostrar e os
// filtros (classificação e nota, como na v1).
export const nps = { ...v1GenericoModule('nps', NpsContent), filters: npsFilters }
