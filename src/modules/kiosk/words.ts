/**
 * The kiosk's and the phone pages' own words in the languages a customer can switch to (#18, the "languages" feature). Keyed by the English,
 * so the kiosk is written in English as before and anything not listed (an owner's own message, a dish without a
 * translation) simply stays as it is. `{name}` stands for a number or a name in the text; a value can be split by
 * plural form (Polish has three). Pure: used by the kiosk page and its browser script.
 *
 * Allergen names follow the official wording of each language's food-labelling rules (EU 1169/2011, Annex II).
 */
export const LANGUAGES = {
  en: { name: 'English', short: 'EN' },
  pl: { name: 'Polski', short: 'PL' },
  es: { name: 'Español', short: 'ES' },
  fr: { name: 'Français', short: 'FR' },
} as const;
export type Lang = keyof typeof LANGUAGES;
export const isLang = (s: string): s is Lang => s in LANGUAGES;

type Forms = string | Partial<Record<Intl.LDMLPluralRule, string>>;
type Entry = Record<Exclude<Lang, 'en'>, Forms>;

export const WORDS: Record<string, Entry> = {
  // Menu
  'Full menu': { pl: 'Całe menu', es: 'Menú completo', fr: 'Menu complet' },
  '{n} dishes': {
    pl: { one: '{n} danie', few: '{n} dania', many: '{n} dań', other: '{n} dania' },
    es: { one: '{n} plato', other: '{n} platos' },
    fr: { one: '{n} plat', other: '{n} plats' },
  },
  '{n} dish': {
    pl: { one: '{n} danie', few: '{n} dania', many: '{n} dań', other: '{n} dania' },
    es: { one: '{n} plato', other: '{n} platos' },
    fr: { one: '{n} plat', other: '{n} plats' },
  },
  Popular: { pl: 'Popularne', es: 'Populares', fr: 'Populaires' },
  'Sold out today': { pl: 'Dziś wyprzedane', es: 'Agotado hoy', fr: 'Épuisé aujourd’hui' },
  'Sold out': { pl: 'Wyprzedane', es: 'Agotado', fr: 'Épuisé' },
  New: { pl: 'Nowość', es: 'Nuevo', fr: 'Nouveau' },
  Sale: { pl: 'Promocja', es: 'Oferta', fr: 'Promo' },
  'No declared allergens': { pl: 'Brak zadeklarowanych alergenów', es: 'Sin alérgenos declarados', fr: 'Aucun allergène déclaré' },
  'No declared allergens.': { pl: 'Brak zadeklarowanych alergenów.', es: 'Sin alérgenos declarados.', fr: 'Aucun allergène déclaré.' },
  "That's the whole menu. Not sure about an allergen? Ask us at the window.": {
    pl: 'To całe menu. Masz pytanie o alergeny? Zapytaj nas w okienku.',
    es: 'Este es todo el menú. ¿Dudas sobre algún alérgeno? Pregúntanos en la ventanilla.',
    fr: 'C’est tout le menu. Un doute sur un allergène ? Demandez-nous au comptoir.',
  },
  'Add {name}': { pl: 'Dodaj: {name}', es: 'Añadir {name}', fr: 'Ajouter {name}' },
  'from {price}': { pl: 'od {price}', es: 'desde {price}', fr: 'à partir de {price}' },
  from: { pl: 'od', es: 'desde', fr: 'dès' },
  // Sales (#19). "up to" first: the shorter template would swallow it.
  Deals: { pl: 'Promocje', es: 'Ofertas', fr: 'Promos' },
  'Save up to {price}': { pl: 'Oszczędzasz do {price}', es: 'Ahorra hasta {price}', fr: 'Économisez jusqu’à {price}' },
  'Save {price}': { pl: 'Oszczędzasz {price}', es: 'Ahorra {price}', fr: 'Économisez {price}' },
  'Sale: save up to {price}': { pl: 'Promocja: oszczędzasz do {price}', es: 'Oferta: ahorra hasta {price}', fr: 'Promo : économisez jusqu’à {price}' },
  'Sale: save {price}': { pl: 'Promocja: oszczędzasz {price}', es: 'Oferta: ahorra {price}', fr: 'Promo : économisez {price}' },
  'ends {time}': { pl: 'do {time}', es: 'hasta las {time}', fr: 'jusqu’à {time}' },
  Language: { pl: 'Język', es: 'Idioma', fr: 'Langue' },
  'Day or night': { pl: 'Dzień lub noc', es: 'Día o noche', fr: 'Jour ou nuit' },
  // Dietary tags
  Vegetarian: { pl: 'Wegetariańskie', es: 'Vegetariano', fr: 'Végétarien' },
  Vegan: { pl: 'Wegańskie', es: 'Vegano', fr: 'Végan' },
  'Gluten free': { pl: 'Bez glutenu', es: 'Sin gluten', fr: 'Sans gluten' },
  Spicy: { pl: 'Ostre', es: 'Picante', fr: 'Épicé' },
  // Basket
  'Your order': { pl: 'Twoje zamówienie', es: 'Tu pedido', fr: 'Votre commande' },
  '{n} items': {
    pl: { one: '{n} pozycja', few: '{n} pozycje', many: '{n} pozycji', other: '{n} pozycji' },
    es: { one: '{n} artículo', other: '{n} artículos' },
    fr: { one: '{n} article', other: '{n} articles' },
  },
  '{n} item': {
    pl: { one: '{n} pozycja', few: '{n} pozycje', many: '{n} pozycji', other: '{n} pozycji' },
    es: { one: '{n} artículo', other: '{n} artículos' },
    fr: { one: '{n} article', other: '{n} articles' },
  },
  'Your order is empty.': { pl: 'Twoje zamówienie jest puste.', es: 'Tu pedido está vacío.', fr: 'Votre commande est vide.' },
  'Tap a dish to add it.': { pl: 'Dotknij dania, aby je dodać.', es: 'Toca un plato para añadirlo.', fr: 'Touchez un plat pour l’ajouter.' },
  Total: { pl: 'Razem', es: 'Total', fr: 'Total' },
  'Your name (optional)': { pl: 'Twoje imię (opcjonalnie)', es: 'Tu nombre (opcional)', fr: 'Votre prénom (facultatif)' },
  'Your name': { pl: 'Twoje imię', es: 'Tu nombre', fr: 'Votre prénom' },
  'Pay by card': { pl: 'Zapłać kartą', es: 'Pagar con tarjeta', fr: 'Payer par carte' },
  'Pay at the window': { pl: 'Zapłać w okienku', es: 'Pagar en la ventanilla', fr: 'Payer au comptoir' },
  'Start again': { pl: 'Zacznij od nowa', es: 'Empezar de nuevo', fr: 'Recommencer' },
  'One fewer': { pl: 'Jedna mniej', es: 'Uno menos', fr: 'Un de moins' },
  Remove: { pl: 'Usuń', es: 'Quitar', fr: 'Retirer' },
  'One more': { pl: 'Jedna więcej', es: 'Uno más', fr: 'Un de plus' },
  // Welcome
  'Welcome to': { pl: 'Witamy w', es: 'Bienvenido a', fr: 'Bienvenue chez' },
  'Tap to start your order': { pl: 'Dotknij, aby zamówić', es: 'Toca para empezar tu pedido', fr: 'Touchez pour commander' },
  'Start your order': { pl: 'Zacznij zamówienie', es: 'Empieza tu pedido', fr: 'Commencez votre commande' },
  'Open now at {name}': { pl: 'Teraz otwarte: {name}', es: 'Abierto ahora en {name}', fr: 'Ouvert maintenant à {name}' },
  'Choose your food': { pl: 'Wybierz jedzenie', es: 'Elige tu comida', fr: 'Choisissez votre repas' },
  'Collect at the hatch when we call your number': {
    pl: 'Odbierz w okienku, gdy wywołamy Twój numer',
    es: 'Recógelo en la ventanilla cuando digamos tu número',
    fr: 'Récupérez votre commande au comptoir quand nous appelons votre numéro',
  },
  // How to pay (src/modules/payments/window.ts)
  'Pay by card here, or cash at the window': { pl: 'Zapłać tu kartą lub gotówką w okienku', es: 'Paga aquí con tarjeta o en efectivo en la ventanilla', fr: 'Payez ici par carte, ou en espèces au comptoir' },
  'Pay by card here, or at the window': { pl: 'Zapłać tu kartą lub w okienku', es: 'Paga aquí con tarjeta o en la ventanilla', fr: 'Payez ici par carte, ou au comptoir' },
  'Pay by card here': { pl: 'Zapłać tu kartą', es: 'Paga aquí con tarjeta', fr: 'Payez ici par carte' },
  'Pay at the window, by card or cash': { pl: 'Zapłać w okienku, kartą lub gotówką', es: 'Paga en la ventanilla, con tarjeta o en efectivo', fr: 'Payez au comptoir, par carte ou en espèces' },
  'Pay cash at the window': { pl: 'Zapłać gotówką w okienku', es: 'Paga en efectivo en la ventanilla', fr: 'Payez en espèces au comptoir' },
  'Pay by card at the window': { pl: 'Zapłać kartą w okienku', es: 'Paga con tarjeta en la ventanilla', fr: 'Payez par carte au comptoir' },
  'Order at the window': { pl: 'Zamów w okienku', es: 'Pide en la ventanilla', fr: 'Commandez au comptoir' },
  'The card machine isn’t working right now: pay at the window, by card or cash.': {
    pl: 'Terminal płatniczy teraz nie działa: zapłać w okienku, kartą lub gotówką.',
    es: 'El datáfono no funciona ahora mismo: paga en la ventanilla, con tarjeta o en efectivo.',
    fr: 'Le terminal de paiement ne fonctionne pas pour le moment : payez au comptoir, par carte ou en espèces.',
  },
  'Cash only right now: please pay at the window.': {
    pl: 'Teraz tylko gotówka: zapłać w okienku.',
    es: 'Ahora mismo solo efectivo: paga en la ventanilla.',
    fr: 'Espèces uniquement pour le moment : payez au comptoir.',
  },
  'The card machine isn’t working right now: please pay by card at the window.': {
    pl: 'Terminal płatniczy teraz nie działa: zapłać kartą w okienku.',
    es: 'El datáfono no funciona ahora mismo: paga con tarjeta en la ventanilla.',
    fr: 'Le terminal de paiement ne fonctionne pas pour le moment : payez par carte au comptoir.',
  },
  "This kiosk can't take payments right now. Please order at the window.": {
    pl: 'Ten kiosk nie przyjmuje teraz płatności. Zamów w okienku.',
    es: 'Este quiosco no acepta pagos ahora mismo. Pide en la ventanilla.',
    fr: 'Cette borne ne peut pas encaisser pour le moment. Commandez au comptoir.',
  },
  // Busy badge (src/modules/orders/wait.ts); the headlines only while they're Hatch's own
  'We’re quiet!': { pl: 'Mamy spokój!', es: '¡Hay poca gente!', fr: 'C’est calme !' },
  'Steady at the moment.': { pl: 'Teraz umiarkowany ruch.', es: 'Ahora mismo hay algo de gente.', fr: 'Affluence modérée en ce moment.' },
  'We’re busy!': { pl: 'Mamy duży ruch!', es: '¡Estamos muy ocupados!', fr: 'Il y a du monde !' },
  'We’re busier than usual.': { pl: 'Mamy większy ruch niż zwykle.', es: 'Hay más gente de lo habitual.', fr: 'Il y a plus de monde que d’habitude.' },
  'Thanks for your patience.': { pl: 'Dziękujemy za cierpliwość.', es: 'Gracias por tu paciencia.', fr: 'Merci de votre patience.' },
  'You should have your order in under 5 minutes.': { pl: 'Zamówienie powinno być gotowe w mniej niż 5 minut.', es: 'Tendrás tu pedido en menos de 5 minutos.', fr: 'Votre commande devrait être prête en moins de 5 minutes.' },
  'You should have your order in about {a}–{b} minutes.': { pl: 'Zamówienie powinno być gotowe za około {a}–{b} minut.', es: 'Tendrás tu pedido en unos {a}–{b} minutos.', fr: 'Votre commande devrait être prête dans environ {a} à {b} minutes.' },
  'You should have your order in over an hour.': { pl: 'Zamówienie będzie gotowe za ponad godzinę.', es: 'Tendrás tu pedido en más de una hora.', fr: 'Votre commande sera prête dans plus d’une heure.' },
  'Ready in under 5 minutes': { pl: 'Gotowe w mniej niż 5 minut', es: 'Listo en menos de 5 minutos', fr: 'Prêt en moins de 5 minutes' },
  'Ready in about {a}–{b} minutes': { pl: 'Gotowe za około {a}–{b} minut', es: 'Listo en unos {a}–{b} minutos', fr: 'Prêt dans environ {a} à {b} minutes' },
  'Ready in over an hour': { pl: 'Gotowe za ponad godzinę', es: 'Listo en más de una hora', fr: 'Prêt dans plus d’une heure' },
  // Dietary needs (#17)
  'Dietary needs?': { pl: 'Potrzeby dietetyczne?', es: '¿Necesidades alimentarias?', fr: 'Régime alimentaire ?' },
  'Choose what you eat and what you avoid. Dishes that don’t suit you are dimmed and marked.': {
    pl: 'Wybierz, co jesz i czego unikasz. Dania, które Ci nie pasują, zostaną przyciemnione i oznaczone.',
    es: 'Elige lo que comes y lo que evitas. Los platos que no te convienen aparecen atenuados y marcados.',
    fr: 'Choisissez ce que vous mangez et ce que vous évitez. Les plats qui ne vous conviennent pas sont grisés et signalés.',
  },
  'I eat': { pl: 'Jem', es: 'Como', fr: 'Je mange' },
  'I avoid': { pl: 'Unikam', es: 'Evito', fr: 'J’évite' },
  'We take care, but can’t rule out traces. Ask the team at the window if you’re unsure.': {
    pl: 'Dbamy o to, ale nie możemy wykluczyć śladowych ilości. W razie wątpliwości zapytaj w okienku.',
    es: 'Tenemos cuidado, pero no podemos descartar trazas. Si tienes dudas, pregunta en la ventanilla.',
    fr: 'Nous faisons attention, mais ne pouvons exclure des traces. En cas de doute, demandez au comptoir.',
  },
  'Clear all': { pl: 'Wyczyść', es: 'Borrar todo', fr: 'Tout effacer' },
  'Show menu': { pl: 'Pokaż menu', es: 'Ver el menú', fr: 'Voir le menu' },
  'Avoiding {n}': { pl: 'Unikam: {n}', es: 'Evitando {n}', fr: '{n} à éviter' },
  'Vegetarian +{n}': { pl: 'Wegetariańskie +{n}', es: 'Vegetariano +{n}', fr: 'Végétarien +{n}' },
  'Vegan +{n}': { pl: 'Wegańskie +{n}', es: 'Vegano +{n}', fr: 'Végan +{n}' },
  'Not vegetarian': { pl: 'Nie wegetariańskie', es: 'No vegetariano', fr: 'Non végétarien' },
  'Not vegan': { pl: 'Nie wegańskie', es: 'No vegano', fr: 'Non végan' },
  'Ask us about allergens': { pl: 'Zapytaj nas o alergeny', es: 'Pregúntenos por los alérgenos', fr: 'Demandez-nous pour les allergènes' },
  'Contains {name}': { pl: 'Zawiera: {name}', es: 'Contiene {name}', fr: 'Contient : {name}' },
  // Idle
  'Are you still there?': { pl: 'Jesteś tam jeszcze?', es: '¿Sigues ahí?', fr: 'Vous êtes toujours là ?' },
  'Starting again in {n} seconds.': {
    pl: { one: 'Zaczynamy od nowa za {n} sekundę.', few: 'Zaczynamy od nowa za {n} sekundy.', many: 'Zaczynamy od nowa za {n} sekund.', other: 'Zaczynamy od nowa za {n} sekundy.' },
    es: { one: 'Volvemos a empezar en {n} segundo.', other: 'Volvemos a empezar en {n} segundos.' },
    fr: { one: 'Nouvelle commande dans {n} seconde.', other: 'Nouvelle commande dans {n} secondes.' },
  },
  "I'm still here": { pl: 'Nadal tu jestem', es: 'Sigo aquí', fr: 'Je suis toujours là' },
  // Item sheet
  Allergens: { pl: 'Alergeny', es: 'Alérgenos', fr: 'Allergènes' },
  "We take care, but can't guarantee any item is free from allergens. Please ask at the window.": {
    pl: 'Dbamy o to, ale nie możemy zagwarantować, że danie nie zawiera alergenów. Zapytaj w okienku.',
    es: 'Tenemos cuidado, pero no podemos garantizar que ningún plato esté libre de alérgenos. Pregunta en la ventanilla.',
    fr: 'Nous faisons attention, mais ne pouvons garantir qu’un plat soit sans allergènes. Demandez au comptoir.',
  },
  Close: { pl: 'Zamknij', es: 'Cerrar', fr: 'Fermer' },
  Add: { pl: 'Dodaj', es: 'Añadir', fr: 'Ajouter' },
  Size: { pl: 'Rozmiar', es: 'Tamaño', fr: 'Taille' },
  'Choose 1': { pl: 'Wybierz 1', es: 'Elige 1', fr: 'Choisissez-en 1' },
  Required: { pl: 'Wymagane', es: 'Obligatorio', fr: 'Obligatoire' },
  Optional: { pl: 'Opcjonalne', es: 'Opcional', fr: 'Facultatif' },
  'Choose {a}–{b}': { pl: 'Wybierz {a}–{b}', es: 'Elige {a}–{b}', fr: 'Choisissez-en {a} à {b}' },
  'Up to {n}': { pl: 'Do {n}', es: 'Hasta {n}', fr: 'Jusqu’à {n}' },
  // Paying and the order number
  'Card payment': { pl: 'Płatność kartą', es: 'Pago con tarjeta', fr: 'Paiement par carte' },
  'Tap your card on the machine': { pl: 'Przyłóż kartę do terminala', es: 'Acerca tu tarjeta al datáfono', fr: 'Présentez votre carte sur le terminal' },
  'Amount to pay': { pl: 'Do zapłaty', es: 'Importe a pagar', fr: 'Montant à payer' },
  'Waiting for your card': { pl: 'Czekamy na Twoją kartę', es: 'Esperando tu tarjeta', fr: 'En attente de votre carte' },
  Cancel: { pl: 'Anuluj', es: 'Cancelar', fr: 'Annuler' },
  'Cancelling…': { pl: 'Anulowanie…', es: 'Cancelando…', fr: 'Annulation…' },
  'Tap, insert or swipe': { pl: 'Przyłóż, włóż lub przeciągnij', es: 'Acerca, inserta o desliza', fr: 'Sans contact, insérez ou glissez' },
  'Your order number': { pl: 'Twój numer zamówienia', es: 'Tu número de pedido', fr: 'Votre numéro de commande' },
  'Show this number at the window and pay': { pl: 'Pokaż ten numer w okienku i zapłać', es: 'Enseña este número en la ventanilla y paga', fr: 'Montrez ce numéro au comptoir et payez' },
  'in cash': { pl: 'gotówką', es: 'en efectivo', fr: 'en espèces' },
  'by card': { pl: 'kartą', es: 'con tarjeta', fr: 'par carte' },
  'Thank you for your order': { pl: 'Dziękujemy za zamówienie', es: 'Gracias por tu pedido', fr: 'Merci pour votre commande' },
  'Your order number will be called when it is ready': {
    pl: 'Wywołamy Twój numer, gdy zamówienie będzie gotowe',
    es: 'Diremos tu número cuando tu pedido esté listo',
    fr: 'Nous appellerons votre numéro quand votre commande sera prête',
  },
  'New order': { pl: 'Nowe zamówienie', es: 'Nuevo pedido', fr: 'Nouvelle commande' },
  "Payment didn't go through": { pl: 'Płatność nie powiodła się', es: 'El pago no se ha completado', fr: 'Le paiement n’a pas abouti' },
  'Please try again or ask at the window.': { pl: 'Spróbuj ponownie lub zapytaj w okienku.', es: 'Inténtalo de nuevo o pregunta en la ventanilla.', fr: 'Réessayez ou demandez au comptoir.' },
  'Back to my order': { pl: 'Wróć do zamówienia', es: 'Volver a mi pedido', fr: 'Retour à ma commande' },
  'No connection right now. Please ask at the window.': { pl: 'Brak połączenia. Zapytaj w okienku.', es: 'Ahora no hay conexión. Pregunta en la ventanilla.', fr: 'Pas de connexion pour le moment. Demandez au comptoir.' },
  'Sorry, {name} just sold out.': { pl: 'Przepraszamy, {name} właśnie się wyprzedało.', es: 'Lo sentimos, {name} se acaba de agotar.', fr: 'Désolé, {name} vient d’être épuisé.' },
  '{name} is no longer available as chosen and was removed from your order.': {
    pl: '{name}: nie jest już dostępne w tej wersji i zostało usunięte z zamówienia.',
    es: '{name} ya no está disponible así y se ha quitado de tu pedido.',
    fr: '{name} n’est plus disponible ainsi et a été retiré de votre commande.',
  },
  '{name} are no longer available as chosen and were removed from your order.': {
    pl: '{name}: nie są już dostępne w tej wersji i zostały usunięte z zamówienia.',
    es: '{name} ya no están disponibles así y se han quitado de tu pedido.',
    fr: '{name} ne sont plus disponibles ainsi et ont été retirés de votre commande.',
  },
  // ---- The phone pages (#40) ----
  Open: { pl: 'Otwarte', es: 'Abierto', fr: 'Ouvert' },
  Closed: { pl: 'Zamknięte', es: 'Cerrado', fr: 'Fermé' },
  Paused: { pl: 'Przerwa', es: 'En pausa', fr: 'En pause' },
  'Not taking phone orders': { pl: 'Bez zamówień przez telefon', es: 'Sin pedidos por móvil', fr: 'Pas de commande par téléphone' },
  'Not taking orders': { pl: 'Nie przyjmujemy zamówień', es: 'No aceptamos pedidos', fr: 'Pas de commande pour le moment' },
  'Busier than usual': { pl: 'Większy ruch niż zwykle', es: 'Más gente de lo habitual', fr: 'Plus de monde que d’habitude' },
  'Please wait whilst we catch up with orders': { pl: 'Poczekaj chwilę, nadrabiamy zamówienia', es: 'Espera un momento mientras nos ponemos al día con los pedidos', fr: 'Merci de patienter, nous rattrapons les commandes en cours' },
  'Sorry, we are not taking orders right now': { pl: 'Przepraszamy, teraz nie przyjmujemy zamówień', es: 'Lo sentimos, ahora mismo no aceptamos pedidos', fr: 'Désolé, nous ne prenons pas de commandes pour le moment' },
  'We’re not taking orders on phones. Please order at the hatch.': { pl: 'Nie przyjmujemy zamówień przez telefon. Zamów w okienku.', es: 'No aceptamos pedidos por móvil. Pide en la ventanilla.', fr: 'Nous ne prenons pas de commandes par téléphone. Commandez au comptoir.' },
  'We’re not open for orders yet. Try again when we’re trading.': { pl: 'Jeszcze nie przyjmujemy zamówień. Spróbuj ponownie, gdy będziemy otwarci.', es: 'Todavía no aceptamos pedidos. Inténtalo de nuevo cuando estemos abiertos.', fr: 'Nous ne prenons pas encore de commandes. Réessayez quand nous serons ouverts.' },
  'We can’t take phone orders right now. Please order at the hatch.': { pl: 'Teraz nie możemy przyjąć zamówienia przez telefon. Zamów w okienku.', es: 'Ahora mismo no podemos aceptar pedidos por móvil. Pide en la ventanilla.', fr: 'Nous ne pouvons pas prendre de commandes par téléphone pour le moment. Commandez au comptoir.' },
  'Tell us and we’ll mark what doesn’t suit you': { pl: 'Powiedz nam, a oznaczymy to, co Ci nie pasuje', es: 'Cuéntanos y marcaremos lo que no te conviene', fr: 'Dites-le-nous et nous signalerons ce qui ne vous convient pas' },
  'Menu sections': { pl: 'Kategorie menu', es: 'Secciones del menú', fr: 'Rubriques du menu' },
  'Prices include VAT. Allergens are listed on each dish; ask at the hatch if you’re unsure.': { pl: 'Ceny zawierają VAT. Alergeny podano przy każdym daniu; w razie wątpliwości zapytaj w okienku.', es: 'Precios con IVA incluido. Los alérgenos figuran en cada plato; si tienes dudas, pregunta en la ventanilla.', fr: 'Prix TVA comprise. Les allergènes sont indiqués pour chaque plat ; en cas de doute, demandez au comptoir.' },
  'View order': { pl: 'Zobacz zamówienie', es: 'Ver pedido', fr: 'Voir la commande' },
  Dish: { pl: 'Danie', es: 'Plato', fr: 'Plat' },
  Back: { pl: 'Wstecz', es: 'Atrás', fr: 'Retour' },
  'Back to the menu': { pl: 'Wróć do menu', es: 'Volver al menú', fr: 'Retour au menu' },
  'Choose {n}': { pl: 'Wybierz {n}', es: 'Elige {n}', fr: 'Choisissez-en {n}' },
  'Still to choose: {name}': { pl: 'Do wyboru: {name}', es: 'Falta elegir: {name}', fr: 'Reste à choisir : {name}' },
  'Still to choose (at least {n}): {name}': { pl: 'Do wyboru (co najmniej {n}): {name}', es: 'Falta elegir (al menos {n}): {name}', fr: 'Reste à choisir (au moins {n}) : {name}' },
  'Add to order': { pl: 'Dodaj do zamówienia', es: 'Añadir al pedido', fr: 'Ajouter à la commande' },
  'so we can call you when it’s ready': { pl: 'żebyśmy mogli Cię zawołać, gdy będzie gotowe', es: 'para avisarte cuando esté listo', fr: 'pour vous appeler quand c’est prêt' },
  'You pay at the window when you collect: card or cash.': { pl: 'Płacisz w okienku przy odbiorze: kartą lub gotówką.', es: 'Pagas en la ventanilla al recogerlo: con tarjeta o en efectivo.', fr: 'Vous payez au comptoir en récupérant votre commande : par carte ou en espèces.' },
  'Place order': { pl: 'Złóż zamówienie', es: 'Hacer el pedido', fr: 'Commander' },
  'Placing your order…': { pl: 'Składanie zamówienia…', es: 'Enviando tu pedido…', fr: 'Envoi de votre commande…' },
  'No signal right now. Please try again: it won’t place your order twice.': { pl: 'Brak zasięgu. Spróbuj ponownie: zamówienie nie zostanie złożone dwa razy.', es: 'Ahora no hay señal. Inténtalo de nuevo: tu pedido no se enviará dos veces.', fr: 'Pas de réseau pour le moment. Réessayez : votre commande ne sera pas passée deux fois.' },
  'That didn’t work. Please try again, or order at the hatch.': { pl: 'Nie udało się. Spróbuj ponownie lub zamów w okienku.', es: 'No ha funcionado. Inténtalo de nuevo o pide en la ventanilla.', fr: 'Cela n’a pas fonctionné. Réessayez ou commandez au comptoir.' },
  'We’re very busy. Please order at the hatch.': { pl: 'Mamy bardzo duży ruch. Zamów w okienku.', es: 'Estamos muy ocupados. Pide en la ventanilla.', fr: 'Il y a beaucoup de monde. Commandez au comptoir.' },
  'Please pay for your last order at the window before ordering again.': { pl: 'Zanim zamówisz ponownie, zapłać w okienku za poprzednie zamówienie.', es: 'Paga tu último pedido en la ventanilla antes de volver a pedir.', fr: 'Payez votre dernière commande au comptoir avant de commander à nouveau.' },
  'A lot of orders are coming from this Wi-Fi or network. Please wait a minute, or order at the hatch.': { pl: 'Z tej sieci przychodzi dużo zamówień. Poczekaj minutę lub zamów w okienku.', es: 'Llegan muchos pedidos desde esta red. Espera un minuto o pide en la ventanilla.', fr: 'Beaucoup de commandes arrivent de ce réseau. Patientez une minute ou commandez au comptoir.' },
  '{name} is sold out.': { pl: '{name}: wyprzedane.', es: '{name}: agotado.', fr: '{name} : épuisé.' },
  // Later days (#58)
  Today: { pl: 'Dzisiaj', es: 'Hoy', fr: 'Aujourd’hui' },
  Tomorrow: { pl: 'Jutro', es: 'Mañana', fr: 'Demain' },
  Day: { pl: 'Dzień', es: 'Día', fr: 'Jour' },
  'You can order now for another day.': { pl: 'Możesz teraz zamówić na inny dzień.', es: 'Puedes pedir ahora para otro día.', fr: 'Vous pouvez commander maintenant pour un autre jour.' },
  'Order for another day, or at the hatch.': { pl: 'Zamów na inny dzień lub w okienku.', es: 'Pide para otro día o en la ventanilla.', fr: 'Commandez pour un autre jour, ou au comptoir.' },
  'No times left for an order this size.': { pl: 'Brak terminów na tak duże zamówienie.', es: 'No quedan horas para un pedido de este tamaño.', fr: 'Plus d’horaire pour une commande de cette taille.' },
  'Your phone number': { pl: 'Twój numer telefonu', es: 'Tu número de teléfono', fr: 'Votre numéro de téléphone' },
  'only in case we can’t make it that day; deleted after 30 days': { pl: 'tylko na wypadek, gdyby nas tego dnia nie było; usuwany po 30 dniach', es: 'solo por si ese día no podemos ir; se borra a los 30 días', fr: 'seulement si nous ne pouvons pas venir ce jour-là ; supprimé après 30 jours' },
  'Add your phone number, so we can tell you if anything changes.': { pl: 'Podaj numer telefonu, abyśmy mogli dać znać, jeśli coś się zmieni.', es: 'Añade tu número de teléfono para avisarte si algo cambia.', fr: 'Ajoutez votre numéro de téléphone pour que nous puissions vous prévenir en cas de changement.' },
  'Some of your order isn’t on the menu that day. Choose another day, or order at the hatch.': { pl: 'Części zamówienia nie ma tego dnia w menu. Wybierz inny dzień lub zamów w okienku.', es: 'Parte de tu pedido no está en el menú ese día. Elige otro día o pide en la ventanilla.', fr: 'Une partie de votre commande n’est pas au menu ce jour-là. Choisissez un autre jour, ou commandez au comptoir.' },
  'This page updates by itself. Our menu brings you back to it.': { pl: 'Ta strona sama się aktualizuje. Wrócisz do niej z naszego menu.', es: 'Esta página se actualiza sola. Puedes volver a ella desde nuestro menú.', fr: 'Cette page se met à jour toute seule. Notre menu vous y ramène.' },
  // Collection times (#58)
  'Fully booked': { pl: 'Brak wolnych terminów', es: 'Completo', fr: 'Complet' },
  'Opens at {time}': { pl: 'Otwarcie o {time}', es: 'Abre a las {time}', fr: 'Ouvre à {time}' },
  'Earliest collection {time}': { pl: 'Najwcześniejszy odbiór: {time}', es: 'Recogida más temprana: {time}', fr: 'Retrait au plus tôt : {time}' },
  'Fully booked for today': { pl: 'Na dziś brak wolnych terminów', es: 'Completo por hoy', fr: 'Complet pour aujourd’hui' },
  'Fully booked for this evening': { pl: 'Na dziś wieczór brak wolnych terminów', es: 'Completo para esta noche', fr: 'Complet pour ce soir' },
  'No collection times left today': { pl: 'Na dziś nie ma już terminów odbioru', es: 'Hoy ya no quedan horas de recogida', fr: 'Plus aucun horaire de retrait aujourd’hui' },
  'You can still order at the hatch.': { pl: 'Nadal możesz zamówić w okienku.', es: 'Aún puedes pedir en la ventanilla.', fr: 'Vous pouvez encore commander au comptoir.' },
  'We’re closed right now': { pl: 'Teraz jest zamknięte', es: 'Ahora mismo está cerrado', fr: 'Nous sommes fermés pour le moment' },
  'Try again when we’re next open.': { pl: 'Spróbuj ponownie, gdy będziemy otwarci.', es: 'Inténtalo de nuevo cuando estemos abiertos.', fr: 'Réessayez quand nous serons ouverts.' },
  'Only 1 collection time left today': { pl: 'Na dziś został tylko 1 termin odbioru', es: 'Hoy solo queda 1 hora de recogida', fr: 'Plus qu’un seul horaire de retrait aujourd’hui' },
  'Only 1 collection time left this evening': { pl: 'Na dziś wieczór został tylko 1 termin odbioru', es: 'Esta noche solo queda 1 hora de recogida', fr: 'Plus qu’un seul horaire de retrait ce soir' },
  'Only {n} collection times left today': {
    pl: { few: 'Na dziś zostały tylko {n} terminy odbioru', other: 'Na dziś zostało tylko {n} terminów odbioru' },
    es: 'Hoy solo quedan {n} horas de recogida',
    fr: 'Plus que {n} horaires de retrait aujourd’hui',
  },
  'Only {n} collection times left this evening': {
    pl: { few: 'Na dziś wieczór zostały tylko {n} terminy odbioru', other: 'Na dziś wieczór zostało tylko {n} terminów odbioru' },
    es: 'Esta noche solo quedan {n} horas de recogida',
    fr: 'Plus que {n} horaires de retrait ce soir',
  },
  'It’s {time}.': { pl: 'To {time}.', es: 'Es {time}.', fr: 'C’est {time}.' },
  'The earliest is {time}.': { pl: 'Najwcześniejszy: {time}.', es: 'La más temprana: {time}.', fr: 'Le plus tôt : {time}.' },
  'When?': { pl: 'Kiedy?', es: '¿Cuándo?', fr: 'Quand ?' },
  Change: { pl: 'Zmień', es: 'Cambiar', fr: 'Modifier' },
  Collect: { pl: 'Odbiór', es: 'Recogida', fr: 'Retrait' },
  'Collect, the soonest we can': { pl: 'Odbiór, najszybciej jak możemy', es: 'Recogida, lo antes posible', fr: 'Retrait, au plus tôt' },
  'Collect from {name}': { pl: 'Odbiór: {name}', es: 'Recogida en {name}', fr: 'Retrait : {name}' },
  'Collect today, {time}': { pl: 'Odbiór dzisiaj, {time}', es: 'Recogida hoy, {time}', fr: 'Retrait aujourd’hui, {time}' },
  // Before "Collect {time}": the shorter template would swallow it.
  'Collect order {n}': { pl: 'Odbierz zamówienie {n}', es: 'Recoger el pedido {n}', fr: 'Récupérer la commande {n}' },
  'Collect {time}': { pl: 'Odbiór {time}', es: 'Recogida {time}', fr: 'Retrait {time}' },
  Full: { pl: 'Zajęte', es: 'Completo', fr: 'Complet' },
  'Too soon': { pl: 'Za wcześnie', es: 'Demasiado pronto', fr: 'Trop tôt' },
  'Nearly full': { pl: 'Prawie zajęte', es: 'Casi completo', fr: 'Presque complet' },
  'Pick a new time': { pl: 'Wybierz nową godzinę', es: 'Elige otra hora', fr: 'Choisissez un autre horaire' },
  'Choose a collection time.': { pl: 'Wybierz godzinę odbioru.', es: 'Elige una hora de recogida.', fr: 'Choisissez un horaire de retrait.' },
  'Place order for {time}': { pl: 'Zamów na {time}', es: 'Pedir para {time}', fr: 'Commander pour {time}' },
  'Someone just took {time}.': { pl: 'Ktoś właśnie zajął {time}.', es: 'Alguien acaba de reservar las {time}.', fr: 'Quelqu’un vient de prendre {time}.' },
  '{time} doesn’t have room for this order.': { pl: 'O {time} nie ma miejsca na to zamówienie.', es: 'A las {time} no cabe este pedido.', fr: 'Il n’y a pas assez de place à {time} pour cette commande.' },
  'Your order is safe. The nearest time is:': { pl: 'Twoje zamówienie jest zachowane. Najbliższy termin:', es: 'Tu pedido está guardado. La hora más cercana es:', fr: 'Votre commande est conservée. L’horaire le plus proche :' },
  'Your order is safe. The nearest times are:': { pl: 'Twoje zamówienie jest zachowane. Najbliższe terminy:', es: 'Tu pedido está guardado. Las horas más cercanas son:', fr: 'Votre commande est conservée. Les horaires les plus proches :' },
  'That’s a big order!': { pl: 'To duże zamówienie!', es: '¡Es un pedido grande!', fr: 'C’est une grosse commande !' },
  'We can’t fit it into one collection time on here. Please order at the hatch.': { pl: 'Nie zmieści się w jednym terminie odbioru. Zamów w okienku.', es: 'No cabe en una sola hora de recogida. Pide en la ventanilla.', fr: 'Elle ne tient pas dans un seul horaire de retrait. Commandez au comptoir.' },
  'No times left today for an order this size.': { pl: 'Na dziś brak terminów na tak duże zamówienie.', es: 'Hoy no quedan horas para un pedido de este tamaño.', fr: 'Plus d’horaire aujourd’hui pour une commande de cette taille.' },
  'Please order at the hatch.': { pl: 'Zamów w okienku.', es: 'Pide en la ventanilla.', fr: 'Commandez au comptoir.' },
  'Please order at the hatch': { pl: 'Zamów w okienku', es: 'Pide en la ventanilla', fr: 'Commandez au comptoir' },
  'You’re booked in': { pl: 'Zarezerwowane', es: 'Reserva confirmada', fr: 'C’est réservé' },
  'We’ve got your order': { pl: 'Mamy Twoje zamówienie', es: 'Tenemos tu pedido', fr: 'Nous avons votre commande' },
  'It’s time to collect': { pl: 'Czas na odbiór', es: 'Es hora de recogerlo', fr: 'C’est l’heure du retrait' },
  'Nothing to pay.': { pl: 'Nic nie płacisz.', es: 'No tienes que pagar nada.', fr: 'Rien à payer.' },
  'Your order {n}': { pl: 'Twoje zamówienie {n}', es: 'Tu pedido {n}', fr: 'Votre commande {n}' },
  'Want a reminder?': { pl: 'Chcesz przypomnienie?', es: '¿Quieres un recordatorio?', fr: 'Voulez-vous un rappel ?' },
  'Add this to your calendar, with an alert.': { pl: 'Dodaj do kalendarza, z powiadomieniem.', es: 'Añádelo a tu calendario, con un aviso.', fr: 'Ajoutez-le à votre agenda, avec une alerte.' },
  'Remind me': { pl: 'Przypomnij mi', es: 'Recuérdamelo', fr: 'Me le rappeler' },
  'Add this to your calendar': { pl: 'Dodaj do kalendarza', es: 'Añádelo a tu calendario', fr: 'Ajoutez-le à votre agenda' },
  'When should it remind you?': { pl: 'Kiedy przypomnieć?', es: '¿Cuándo te avisamos?', fr: 'Quand faut-il vous le rappeler ?' },
  '{n} minutes before': { pl: '{n} minut wcześniej', es: '{n} minutos antes', fr: '{n} minutes avant' },
  'For your calendar, {n} minutes before.': { pl: 'Do kalendarza, {n} minut wcześniej.', es: 'Para tu calendario, {n} minutos antes.', fr: 'Pour votre agenda, {n} minutes avant.' },
  'Google Calendar sets the alert itself. You can change it there.': { pl: 'Kalendarz Google sam ustawia powiadomienie. Możesz je tam zmienić.', es: 'Google Calendar pone el aviso. Puedes cambiarlo allí.', fr: 'Google Agenda règle l’alerte lui-même. Vous pouvez la modifier là-bas.' },
  'Open Google Calendar': { pl: 'Otwórz Kalendarz Google', es: 'Abrir Google Calendar', fr: 'Ouvrir Google Agenda' },
  'Use a different calendar': { pl: 'Użyj innego kalendarza', es: 'Usar otro calendario', fr: 'Utiliser un autre agenda' },
  'This downloads a file. Open it to add it to your calendar.': { pl: 'Pobierze się plik. Otwórz go, aby dodać do kalendarza.', es: 'Se descarga un archivo. Ábrelo para añadirlo a tu calendario.', fr: 'Un fichier est téléchargé. Ouvrez-le pour l’ajouter à votre agenda.' },
  'Opened in Google Calendar.': { pl: 'Otwarto w Kalendarzu Google.', es: 'Abierto en Google Calendar.', fr: 'Ouvert dans Google Agenda.' },
  'Add it again, and delete the old one.': { pl: 'Dodaj ponownie i usuń stare.', es: 'Añádelo de nuevo y borra el anterior.', fr: 'Ajoutez-le de nouveau et supprimez l’ancien.' },
  Reminder: { pl: 'Przypomnienie', es: 'Recordatorio', fr: 'Rappel' },
  'Your time has changed': { pl: 'Godzina odbioru się zmieniła', es: 'Tu hora ha cambiado', fr: 'Votre horaire a changé' },
  'Add it to your calendar again.': { pl: 'Dodaj do kalendarza ponownie.', es: 'Añádela de nuevo a tu calendario.', fr: 'Ajoutez-le de nouveau à votre agenda.' },
  'Add again': { pl: 'Dodaj ponownie', es: 'Añadir de nuevo', fr: 'Ajouter de nouveau' },
  'Cancel order': { pl: 'Anuluj zamówienie', es: 'Cancelar el pedido', fr: 'Annuler la commande' },
  'You can cancel until {time}.': { pl: 'Możesz anulować do {time}.', es: 'Puedes cancelar hasta las {time}.', fr: 'Vous pouvez annuler jusqu’à {time}.' },
  'Cancel this order?': { pl: 'Anulować to zamówienie?', es: '¿Cancelar este pedido?', fr: 'Annuler cette commande ?' },
  'We’ll give your time to someone else, and we might not have it again.': { pl: 'Oddamy Twój termin komuś innemu i może już nie być wolny.', es: 'Daremos tu hora a otra persona y quizá no vuelva a estar libre.', fr: 'Nous donnerons votre horaire à quelqu’un d’autre, et il ne sera peut-être plus libre.' },
  'Yes, cancel it': { pl: 'Tak, anuluj', es: 'Sí, cancelar', fr: 'Oui, annuler' },
  'Keep my order': { pl: 'Zachowaj zamówienie', es: 'Mantener mi pedido', fr: 'Garder ma commande' },
  'It’s too late to cancel here. Please ask at the hatch.': { pl: 'Tutaj jest już za późno na anulowanie. Zapytaj w okienku.', es: 'Ya es tarde para cancelar aquí. Pregunta en la ventanilla.', fr: 'Il est trop tard pour annuler ici. Demandez au comptoir.' },
  'Please cancel on the phone that placed the order, or ask at the hatch.': { pl: 'Anuluj na telefonie, z którego zamówiono, lub zapytaj w okienku.', es: 'Cancela en el móvil con el que pediste o pregunta en la ventanilla.', fr: 'Annulez sur le téléphone qui a passé la commande, ou demandez au comptoir.' },
  'That didn’t work. Please try again, or ask at the hatch.': { pl: 'Nie udało się. Spróbuj ponownie lub zapytaj w okienku.', es: 'No ha funcionado. Inténtalo de nuevo o pregunta en la ventanilla.', fr: 'Cela n’a pas fonctionné. Réessayez ou demandez au comptoir.' },
  // Notifications about an order (#59)
  'In your calendar, or as a notification.': { pl: 'W kalendarzu lub jako powiadomienie.', es: 'En tu calendario o como notificación.', fr: 'Dans votre agenda, ou par notification.' },
  'With an alert before you collect.': { pl: 'Z przypomnieniem przed odbiorem.', es: 'Con un aviso antes de recoger.', fr: 'Avec une alerte avant le retrait.' },
  'Get notifications': { pl: 'Otrzymuj powiadomienia', es: 'Recibir notificaciones', fr: 'Recevoir des notifications' },
  'A reminder, if your time changes, and when it’s ready.': { pl: 'Przypomnienie, zmiana godziny i gdy będzie gotowe.', es: 'Un recordatorio, si cambia tu hora y cuando esté listo.', fr: 'Un rappel, si votre horaire change et quand c’est prêt.' },
  'A reminder, and if your time changes.': { pl: 'Przypomnienie i zmiana godziny.', es: 'Un recordatorio y si cambia tu hora.', fr: 'Un rappel, et si votre horaire change.' },
  'No thanks': { pl: 'Nie, dziękuję', es: 'No, gracias', fr: 'Non merci' },
  'Only about this order, never adverts.': { pl: 'Tylko o tym zamówieniu, nigdy reklamy.', es: 'Solo sobre este pedido, nunca publicidad.', fr: 'Uniquement pour cette commande, jamais de publicité.' },
  'On an iPhone, first add us to your Home Screen. Ordering next time is then one tap.': { pl: 'Na iPhonie najpierw dodaj nas do ekranu początkowego. Następnym razem zamówisz jednym dotknięciem.', es: 'En un iPhone, primero añádenos a tu pantalla de inicio. La próxima vez podrás pedir con un toque.', fr: 'Sur iPhone, ajoutez-nous d’abord à votre écran d’accueil. La prochaine fois, vous commanderez en un geste.' },
  'Tap Share in your browser.': { pl: 'Dotknij Udostępnij w przeglądarce.', es: 'Toca Compartir en tu navegador.', fr: 'Touchez Partager dans votre navigateur.' },
  'Tap “Add to Home Screen”.': { pl: 'Dotknij „Dodaj do ekranu początkowego”.', es: 'Toca «Añadir a pantalla de inicio».', fr: 'Touchez « Sur l’écran d’accueil ».' },
  'Open us from your Home Screen, and choose your reminder.': { pl: 'Otwórz nas z ekranu początkowego i wybierz przypomnienie.', es: 'Ábrenos desde tu pantalla de inicio y elige tu recordatorio.', fr: 'Ouvrez-nous depuis votre écran d’accueil et choisissez votre rappel.' },
  'Allow notifications': { pl: 'Zezwól na powiadomienia', es: 'Permitir notificaciones', fr: 'Autoriser les notifications' },
  'Turn off': { pl: 'Wyłącz', es: 'Desactivar', fr: 'Désactiver' },
  'Notifications are on': { pl: 'Powiadomienia są włączone', es: 'Notificaciones activadas', fr: 'Les notifications sont activées' },
  'We’ll tell you when to collect, and if anything changes.': { pl: 'Powiemy, kiedy odebrać i czy coś się zmieni.', es: 'Te diremos cuándo recoger y si algo cambia.', fr: 'Nous vous dirons quand venir, et si quelque chose change.' },
  'We’ll tell you the moment it’s ready.': { pl: 'Damy znać, gdy tylko będzie gotowe.', es: 'Te avisaremos en cuanto esté listo.', fr: 'Nous vous préviendrons dès que c’est prêt.' },
  'Want to know when it’s ready?': { pl: 'Chcesz wiedzieć, kiedy będzie gotowe?', es: '¿Quieres saber cuándo está listo?', fr: 'Voulez-vous savoir quand c’est prêt ?' },
  'Get a notification on this phone.': { pl: 'Otrzymaj powiadomienie na tym telefonie.', es: 'Recibe una notificación en este móvil.', fr: 'Recevez une notification sur ce téléphone.' },
  'Notify me': { pl: 'Powiadom mnie', es: 'Avísame', fr: 'Me prévenir' },
  'Notifications are blocked. Allow them for this page in your phone’s settings, then try again.': { pl: 'Powiadomienia są zablokowane. Zezwól na nie w ustawieniach telefonu i spróbuj ponownie.', es: 'Las notificaciones están bloqueadas. Permítelas en los ajustes del móvil e inténtalo de nuevo.', fr: 'Les notifications sont bloquées. Autorisez-les dans les réglages du téléphone, puis réessayez.' },
  'Notifications don’t work in this browser.': { pl: 'Powiadomienia nie działają w tej przeglądarce.', es: 'Las notificaciones no funcionan en este navegador.', fr: 'Les notifications ne fonctionnent pas dans ce navigateur.' },
  'It’s too late for a reminder.': { pl: 'Jest już za późno na przypomnienie.', es: 'Ya es tarde para un recordatorio.', fr: 'Il est trop tard pour un rappel.' },
  'Too many phones are following this order.': { pl: 'Zbyt wiele telefonów śledzi to zamówienie.', es: 'Demasiados móviles siguen este pedido.', fr: 'Trop de téléphones suivent cette commande.' },
  'This order is finished.': { pl: 'To zamówienie jest zakończone.', es: 'Este pedido ha terminado.', fr: 'Cette commande est terminée.' },
  'Time to collect your order': { pl: 'Czas odebrać zamówienie', es: 'Es hora de recoger tu pedido', fr: 'Il est temps de récupérer votre commande' },
  'Your collection time has changed': { pl: 'Godzina odbioru się zmieniła', es: 'Tu hora de recogida ha cambiado', fr: 'Votre horaire de retrait a changé' },
  'Order {n} is ready': { pl: 'Zamówienie {n} jest gotowe', es: 'El pedido {n} está listo', fr: 'La commande {n} est prête' },
  'Come to the window.': { pl: 'Podejdź do okienka.', es: 'Ven a la ventanilla.', fr: 'Venez au comptoir.' },
  // The order's own page
  Order: { pl: 'Zamówienie', es: 'Pedido', fr: 'Commande' },
  Progress: { pl: 'Postęp', es: 'Progreso', fr: 'Avancement' },
  'Order received': { pl: 'Zamówienie przyjęte', es: 'Pedido recibido', fr: 'Commande reçue' },
  'Order cancelled': { pl: 'Zamówienie anulowane', es: 'Pedido cancelado', fr: 'Commande annulée' },
  'Order refunded': { pl: 'Zwrócono pieniądze', es: 'Pedido reembolsado', fr: 'Commande remboursée' },
  'Payment cancelled': { pl: 'Płatność anulowana', es: 'Pago cancelado', fr: 'Paiement annulé' },
  'Enjoy your food!': { pl: 'Smacznego!', es: '¡Que aproveche!', fr: 'Bon appétit !' },
  'Ask at the hatch if this isn’t right.': { pl: 'Jeśli to pomyłka, zapytaj w okienku.', es: 'Si no es correcto, pregunta en la ventanilla.', fr: 'Si ce n’est pas normal, demandez au comptoir.' },
  'Thanks for ordering from {name}.': { pl: 'Dziękujemy za zamówienie w {name}.', es: 'Gracias por pedir en {name}.', fr: 'Merci d’avoir commandé chez {name}.' },
  'We’ll call your name.': { pl: 'Zawołamy Cię po imieniu.', es: 'Te llamaremos por tu nombre.', fr: 'Nous vous appellerons par votre prénom.' },
  'Pay {price} at the window': { pl: 'Zapłać {price} w okienku', es: 'Paga {price} en la ventanilla', fr: 'Payez {price} au comptoir' },
  'Card or cash, when you collect.': { pl: 'Kartą lub gotówką przy odbiorze.', es: 'Con tarjeta o en efectivo, al recogerlo.', fr: 'Par carte ou en espèces, au retrait.' },
  'Keep this page open: it updates by itself.': { pl: 'Nie zamykaj tej strony: odświeża się sama.', es: 'Deja esta página abierta: se actualiza sola.', fr: 'Gardez cette page ouverte : elle se met à jour toute seule.' },
  // Order statuses, while they keep Hatch's names (`data-tr="status:"`): "New" here isn't a new dish.
  'status:New': { pl: 'Przyjęte', es: 'Recibido', fr: 'Reçue' },
  'status:Preparing': { pl: 'W przygotowaniu', es: 'En preparación', fr: 'En préparation' },
  'status:Ready to collect': { pl: 'Gotowe do odbioru', es: 'Listo para recoger', fr: 'Prête à récupérer' },
  'status:Ready': { pl: 'Gotowe', es: 'Listo', fr: 'Prête' },
  'status:Collected': { pl: 'Odebrane', es: 'Recogido', fr: 'Récupérée' },
  // Allergens: short (menu tags, the dialog) and in full (the item sheet)
  Celery: { pl: 'Seler', es: 'Apio', fr: 'Céleri' },
  Gluten: { pl: 'Gluten', es: 'Gluten', fr: 'Gluten' },
  Crustaceans: { pl: 'Skorupiaki', es: 'Crustáceos', fr: 'Crustacés' },
  Eggs: { pl: 'Jaja', es: 'Huevos', fr: 'Œufs' },
  Fish: { pl: 'Ryby', es: 'Pescado', fr: 'Poisson' },
  Lupin: { pl: 'Łubin', es: 'Altramuces', fr: 'Lupin' },
  Milk: { pl: 'Mleko', es: 'Leche', fr: 'Lait' },
  Molluscs: { pl: 'Mięczaki', es: 'Moluscos', fr: 'Mollusques' },
  Mustard: { pl: 'Gorczyca', es: 'Mostaza', fr: 'Moutarde' },
  Nuts: { pl: 'Orzechy', es: 'Frutos de cáscara', fr: 'Fruits à coque' },
  Peanuts: { pl: 'Orzeszki ziemne', es: 'Cacahuetes', fr: 'Arachides' },
  Sesame: { pl: 'Sezam', es: 'Sésamo', fr: 'Sésame' },
  Soya: { pl: 'Soja', es: 'Soja', fr: 'Soja' },
  Sulphites: { pl: 'Siarczyny', es: 'Sulfitos', fr: 'Sulfites' },
  'Cereals containing gluten': { pl: 'Zboża zawierające gluten', es: 'Cereales que contienen gluten', fr: 'Céréales contenant du gluten' },
  'Tree nuts': { pl: 'Orzechy', es: 'Frutos de cáscara', fr: 'Fruits à coque' },
  'Sulphur dioxide / sulphites': { pl: 'Dwutlenek siarki i siarczyny', es: 'Dióxido de azufre y sulfitos', fr: 'Anhydride sulfureux et sulfites' },
};

/** Templates (keys with `{…}`) as patterns over the English, built once. */
const TEMPLATES = Object.keys(WORDS)
  .filter((k) => k.includes('{'))
  .map((k) => {
    const names: string[] = [];
    const source = k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\w+)\\?\}/g, (_, n: string) => (names.push(n), '(.+?)'));
    return { key: k, names, re: new RegExp(`^${source}$`) };
  });

const plurals = new Map<string, Intl.PluralRules>();
function pick(forms: Forms, lang: string, n: number | undefined): string {
  if (typeof forms === 'string') return forms;
  if (n === undefined) return forms.other ?? Object.values(forms)[0]!;
  let rules = plurals.get(lang);
  if (!rules) plurals.set(lang, (rules = new Intl.PluralRules(lang)));
  return forms[rules.select(n)] ?? forms.other ?? Object.values(forms)[0]!;
}

const DAY = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Fri 2 Jan" (as `slotDay` writes it) in another language; anything else as it is. It's always within weeks of now. */
function localDay(lang: Lang, text: string): string {
  const m = DAY.exec(text);
  if (!m) return text;
  const now = new Date(), month = MONTHS.indexOf(m[2]!);
  // The year isn't written: the one that puts it nearest to today.
  const at = [-1, 0, 1].map((y) => Date.UTC(now.getUTCFullYear() + y, month, Number(m[1]), 12)).sort((a, b) => Math.abs(a - now.getTime()) - Math.abs(b - now.getTime()))[0]!;
  return new Intl.DateTimeFormat(lang, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', '');
}

/**
 * The English text in `lang`, or the text itself when there's no translation. Works on finished English ("Up to 3",
 * "Contains milk") by matching the templates; values filled in are translated too where they're words we know.
 * `menu` is the owner's translations of their menu in this language.
 */
export function translate(lang: Lang, english: string, menu?: Record<string, string>): string {
  if (lang === 'en' || !english) return english;
  // Hatch's own words first, so an owner's translation can't change "Total" or an allergen's name (#47, B3); then the
  // owner's menu translations (a dish, a size, an extra).
  const exact = WORDS[english];
  if (exact) return pick(exact[lang], lang, undefined);
  if (menu?.[english]) return menu[english];
  for (const t of TEMPLATES) {
    const m = t.re.exec(english);
    if (!m) continue;
    const values = Object.fromEntries(t.names.map((n, i) => [n, m[i + 1]!]));
    const n = values.n !== undefined ? Number(values.n) : undefined;
    return pick(WORDS[t.key]![lang], lang, n).replace(/\{(\w+)\}/g, (_, k: string) => {
      const v = values[k] ?? '';
      // "Contains gluten, milk": translate each word we know, keep the rest.
      return v
        .split(', ')
        .map((part) => {
          const known = WORDS[part] ?? WORDS[part.charAt(0).toUpperCase() + part.slice(1)];
          if (!known) return menu?.[part] ?? localDay(lang, part);
          const word = pick(known[lang], lang, undefined);
          return part === part.toLowerCase() ? word.toLowerCase() : word;
        })
        .join(', ');
    });
  }
  // A day, alone or before a time.
  const [day, ...rest] = english.split(', ');
  return [localDay(lang, day!), ...rest].join(', ');
}
