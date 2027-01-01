import type { SectionType, SiteDoc } from "./doc";

type Words = [title: string, text: string];
/**
 * What a good site for one kind of business usually contains. Services and
 * steps are typical for the trade, not facts about a business, so the starter
 * lists them for the team to confirm whenever it uses them.
 */
export type Trade = {
  id: string;
  label: string;
  match: RegExp;
  theme: SiteDoc["theme"];
  /** Completes "… in Van Nuys". Empty means open with the business name. */
  does: string;
  line: string;
  button: string;
  servicesHeading: string;
  services: Words[];
  steps: Words[];
  questions: string[];
  closing: [heading: string, text: string];
  order: SectionType[];
  /** Photo fills the whole opening when there is one. */
  cover?: boolean;
  list?: boolean;
};

const look = (style: SiteDoc["theme"]["style"], primary: string, accent: string) => ({ style, primary, accent });
const QUOTE_STEPS: Words[] = [["Tell us about the job", "Call or send a message and describe what you need."], ["Get a price", "We look at the work and tell you what it costs before we start."], ["We do the work", "We agree on a day, get it done and clean up after ourselves."]];
const WORK: SectionType[] = ["services", "steps", "gallery", "about", "reviews", "faq"];
const VISIT: SectionType[] = ["about", "services", "gallery", "reviews", "faq"];

export const TRADES: Trade[] = [
  {
    id: "plumbing", label: "Plumbing", match: /plumb|drain|sewer|water heater/, theme: look("craft", "#0b5f8a", "#f2a516"), does: "Plumbing repairs and installs", line: "Leaks, clogged drains, water heaters and the jobs in between.", button: "Ask for a quote",
    servicesHeading: "What we fix", services: [["Drain cleaning", "Slow or blocked kitchen, bath and main drains."], ["Leak repair", "Finding and fixing leaks in pipes, faucets and toilets."], ["Water heaters", "Repairs and replacements, tank or tankless."], ["Fixtures", "Faucets, sinks, toilets and disposals installed."], ["Repiping", "Replacing old or corroded pipe."], ["Sewer lines", "Inspection, cleaning and repair."]],
    steps: QUOTE_STEPS, questions: ["Do you come out the same day?", "Do you charge to give a quote?", "Which areas do you cover?", "Are you licensed and insured?"], closing: ["Got a leak?", "Tell us what's happening and we'll tell you what to do next."], order: WORK, list: true,
  },
  {
    id: "electrical", label: "Electrical", match: /electric(?!.*(vehicle|car))/, theme: look("craft", "#1f2f46", "#ffc21a"), does: "Electrical work", line: "Panels, wiring, lighting and repairs for homes and businesses.", button: "Ask for a quote",
    servicesHeading: "What we do", services: [["Repairs", "Outlets, switches and breakers that stopped working."], ["Panel upgrades", "More capacity for older homes and new appliances."], ["Lighting", "Indoor, outdoor and recessed lighting."], ["Car chargers", "Home charging stations wired and mounted."], ["Rewiring", "Replacing old or unsafe wiring."], ["Ceiling fans", "New fans installed and old ones replaced."]],
    steps: QUOTE_STEPS, questions: ["Do you take small jobs?", "Do you handle permits?", "Which areas do you cover?", "Are you licensed and insured?"], closing: ["Need an electrician?", "Tell us about the job and we'll get back to you with a time."], order: WORK,
  },
  {
    id: "hvac", label: "Heating and cooling", match: /hvac|heating|air.?condition|cooling|furnace/, theme: look("craft", "#0f6e72", "#ff8a3d"), does: "Heating and air conditioning", line: "Repairs, tune-ups and new systems for hot summers and cold mornings.", button: "Book a visit",
    servicesHeading: "How we can help", services: [["AC repair", "When it's blowing warm, leaking or won't start."], ["Heating repair", "Furnaces and heat pumps looked at and fixed."], ["New systems", "Help choosing and installing the right size."], ["Tune-ups", "A yearly check before the season starts."], ["Ducts", "Sealing, repair and replacement."], ["Thermostats", "Smart thermostats installed and set up."]],
    steps: [["Call or message us", "Tell us what the system is doing, or not doing."], ["We take a look", "We find the cause and explain your options."], ["You decide", "You get a price before any work starts."]], questions: ["How often should I get a tune-up?", "Should I repair or replace my system?", "Do you offer payment plans?", "Which areas do you cover?"], closing: ["Too hot, or too cold?", "Tell us what's going on and we'll find you a time."], order: WORK,
  },
  {
    id: "roofing", label: "Roofing and building", match: /roof|contractor|construct|remodel|builder|carpent|floor|paint|concrete|mason|fence|window|\bdoor|\btile|restoration|cabinet|handyman/, theme: look("craft", "#a63a1e", "#e9b44c"), does: "Building and repair work", line: "From small repairs to full projects, inside and out.", button: "Ask for a quote",
    servicesHeading: "What we do", services: [["Repairs", "Damage and wear put right before it spreads."], ["Full projects", "Planned and built from start to finish."], ["Replacements", "Old materials taken out and new ones put in."], ["Inspections", "A clear look at what needs doing now and what can wait."]],
    steps: [["Show us the job", "Send photos or ask us to come by."], ["Get a written quote", "What we'll do, what it costs and how long it takes."], ["We build it", "You know who is coming and when."]], questions: ["Are you licensed and insured?", "Do you give written quotes?", "How soon could you start?", "Do you handle permits?"], closing: ["Have a project in mind?", "Send us a few photos and tell us what you're hoping for."], order: ["gallery", "services", "steps", "about", "reviews", "faq"], cover: true,
  },
  {
    id: "garden", label: "Landscaping and pools", match: /landscap|garden|lawn|\btree|pool|irrigat|nursery/, theme: look("porch", "#2e6b3a", "#f0b94a"), does: "Gardens and yards", line: "Design, planting and regular care that suits Valley summers.", button: "Ask for a quote",
    servicesHeading: "What we look after", services: [["Regular care", "Mowing, pruning and tidying on a schedule."], ["New gardens", "Planting plans, beds and pathways."], ["Low-water yards", "Native plants and gravel in place of thirsty lawns."], ["Irrigation", "Sprinklers and drip lines set up and repaired."], ["Trees", "Trimming, shaping and removal."], ["Cleanups", "One-time clear-outs for yards that got away."]],
    steps: [["Walk us through it", "Show us the yard and tell us how you use it."], ["Get a plan and a price", "What we'd plant or fix, and what it costs."], ["We keep it growing", "One visit, or regular care."]], questions: ["Do you do one-time cleanups?", "Can you replace a lawn with low-water plants?", "How often do you come?", "Do you take away the clippings?"], closing: ["Want your yard back?", "Send a photo and we'll tell you where we'd start."], order: ["gallery", "services", "steps", "about", "reviews", "faq"], cover: true,
  },
  {
    id: "cleaning", label: "Cleaning", match: /clean|maid|janitor|carpet|pressure wash/, theme: look("porch", "#1c6c8c", "#f7a77b"), does: "House and office cleaning", line: "Regular visits, deep cleans and move-outs.", button: "Get a price",
    servicesHeading: "Ways we can help", services: [["Regular cleaning", "Weekly, every two weeks or monthly."], ["Deep cleaning", "Ovens, grout, baseboards and the places that get skipped."], ["Move-in and move-out", "Empty homes ready for whoever is next."], ["Offices", "Before you open or after you close."]],
    steps: [["Tell us about the place", "Size, pets and what matters most to you."], ["Pick a time", "One visit or a regular slot."], ["Come home to clean", "Tell us if we missed anything and we'll fix it."]], questions: ["Do you bring your own supplies?", "Do I need to be home?", "Are you insured?", "Can I get the same person each time?"], closing: ["Ready for a clean house?", "Tell us the size of the place and we'll send a price."], order: ["services", "steps", "about", "reviews", "gallery", "faq"],
  },
  {
    id: "auto", label: "Auto repair and detailing", match: /auto|car (wash|repair|detail)|mechanic|tire|brake|transmission|body shop|detailing|smog|vehicle/, theme: look("night", "#e5482d", "#f5c445"), does: "Car repair and care", line: "Straight answers about what your car needs, and what can wait.", button: "Book your car in",
    servicesHeading: "In the shop", services: [["Diagnostics", "Warning lights and strange noises tracked down."], ["Brakes", "Pads, rotors and fluid."], ["Oil and service", "Regular maintenance to keep it running."], ["Tires and alignment", "New tires, rotation and balancing."], ["Engine and cooling", "Leaks, belts, hoses and overheating."], ["AC", "Recharge and repair."]],
    steps: [["Bring it in", "Call ahead or stop by."], ["We check it over", "You hear what we found and what it costs."], ["You say go", "No work starts until you agree."]], questions: ["Do I need an appointment?", "Which makes do you work on?", "Do you guarantee your work?", "Can I wait while you work?"], closing: ["Something not sounding right?", "Tell us the make, the year and what it's doing."], order: ["services", "steps", "about", "gallery", "reviews", "faq"], cover: true, list: true,
  },
  {
    id: "cafe", label: "Café or bakery", match: /caf[eé]|coffee|bakery|dessert|donut|ice cream|juice|tea\b|pastr/, theme: look("table", "#7a3b12", "#d99a2b"), does: "Coffee and baking", line: "Come in, sit down, or take it with you.", button: "Get directions",
    servicesHeading: "What we make", services: [], steps: [], questions: ["Do you take orders ahead?", "Do you make cakes to order?", "Is there parking?"], closing: ["Come by", "We'd love to see you."], order: ["menu", "about", "gallery", "services", "reviews", "faq"],
  },
  {
    id: "restaurant", label: "Restaurant or bar", match: /restaurant|\bbar\b|pizz|food|eatery|diner|grill|taco|taquer|brew|wine|\bdeli\b|hot dog|sushi|kitchen|bbq|cater/, theme: look("table", "#8a2f1d", "#d99a2b"), does: "", line: "", button: "See the menu",
    servicesHeading: "More than dinner", services: [], steps: [], questions: ["Do you take reservations?", "Do you cater?", "Is there parking?", "Do you have vegetarian dishes?"], closing: ["Hungry?", "Call to order, or just come in."], order: ["menu", "gallery", "about", "services", "reviews", "faq"], cover: true,
  },
  {
    id: "barber", label: "Barber or tattoo", match: /barber|tattoo|pierc/, theme: look("night", "#d9a441", "#b3392e"), does: "Cuts and shaves", line: "Walk in or book ahead.", button: "Book a chair",
    servicesHeading: "On the board", services: [["Haircut", "Scissors, clippers or both."], ["Beard trim", "Shaped and lined up."], ["Hot towel shave", "The slow, proper kind."], ["Kids' cuts", "Patient with wrigglers."]],
    steps: [], questions: ["Do you take walk-ins?", "How do I book?", "How do I cancel?"], closing: ["Due for a cut?", "Call to book or walk in."], order: ["services", "gallery", "about", "reviews", "faq"], cover: true, list: true,
  },
  {
    id: "salon", label: "Salon, spa or wellness", match: /salon|spa\b|beauty|nail|massage|yoga|wellness|skin|hair|lash|brow|wax|pilates/, theme: look("calm", "#7b4b5e", "#d7a08b"), does: "Hair, skin and a quiet hour", line: "Take your time. We will too.", button: "Book an appointment",
    servicesHeading: "Treatments", services: [["Hair", "Cuts, color and styling."], ["Nails", "Manicures and pedicures."], ["Skin", "Facials and waxing."], ["Massage", "For sore backs and long weeks."]],
    steps: [], questions: ["How do I cancel or move an appointment?", "How early should I arrive?", "Do you sell gift cards?"], closing: ["Ready when you are", "Book by phone and we'll find you a time."], order: ["services", "about", "gallery", "reviews", "faq"],
  },
  {
    id: "clinic", label: "Dentist or clinic", match: /dent(al|ist)|orthodon|clinic|medical|therap|doctor|physician|health|chiro|optom|pediatr|acupunct/, theme: look("calm", "#1f6570", "#e0a458"), does: "Care for you and your family", line: "Clear explanations, and time for your questions.", button: "Request an appointment",
    servicesHeading: "How we can help", services: [["Checkups", "Regular visits that catch things early."], ["Treatment", "Explained first, including what it costs."], ["New patients", "Help with forms and records."], ["Urgent visits", "Call us and we'll tell you what to do."]],
    steps: [["Request a time", "Call or send a message."], ["Bring your details", "Your insurance card and a list of medicines."], ["Meet the team", "We go through everything before we start."]], questions: ["Are you taking new patients?", "Which insurance do you accept?", "What should I bring?", "What do I do in an emergency?"], closing: ["New here?", "Call and we'll walk you through your first visit."], order: ["services", "about", "steps", "reviews", "faq", "gallery"],
  },
  {
    id: "office", label: "Legal, tax and finance", match: /\blaw|legal|attorney|account|bookkeep|tax|insur|financ|mortgage|notary|immigration|consult|advis/, theme: look("ledger", "#1f3a5f", "#b08a3e"), does: "", line: "", button: "Arrange a call",
    servicesHeading: "What we handle", services: [], steps: [["Tell us the situation", "A short call to see whether we can help."], ["Know the cost", "We explain the fee before you commit."], ["We take it from there", "And keep you posted as it moves."]], questions: ["What does a first call cost?", "What should I bring?", "How do you charge?", "Do you speak other languages?"], closing: ["Have a question?", "Start with a short call. Tell us what it's about and when suits you."], order: ["services", "about", "steps", "reviews", "faq"], list: true,
  },
  {
    id: "fitness", label: "Gym or studio", match: /gym|fitness|martial|boxing|crossfit|dance|karate|jiu|train/, theme: look("night", "#c8f03c", "#ff5a36"), does: "Training for every level", line: "First time or tenth year, there's a class for you.", button: "Try a class",
    servicesHeading: "Classes", services: [["Beginners", "Learn the basics at your own pace."], ["Group classes", "Train with people who notice when you're missing."], ["One to one", "A plan made for you."], ["Kids", "Confidence, and plenty of running around."]],
    steps: [["Pick a class", "Call us if you're not sure where to start."], ["Come as you are", "Wear something you can move in."], ["Keep going", "Choose a membership that fits."]], questions: ["Do I need experience?", "What should I bring?", "Can I try before joining?", "How do I cancel?"], closing: ["First class?", "Tell us what you're after and we'll point you to the right one."], order: ["services", "steps", "gallery", "about", "reviews", "faq"], cover: true,
  },
  {
    id: "pets", label: "Pets and vets", match: /\bpet|vet\b|veterin|groom|dog|cat\b|animal/, theme: look("porch", "#a8452c", "#4f8a8b"), does: "Good care for good animals", line: "We treat them like ours.", button: "Book a visit",
    servicesHeading: "What we do", services: [["Grooming", "Baths, trims and nails."], ["Day care", "Company and exercise while you're at work."], ["Boarding", "Overnight stays."], ["Walks", "Regular walks close to home."]],
    steps: [["Say hello", "Tell us about your animal and their habits."], ["Meet us", "Come by so they can get used to the place."], ["Leave them with us", "We'll tell you how they did."]], questions: ["Which vaccinations do you need?", "Do you take nervous animals?", "How far ahead should I book?"], closing: ["Want to meet us?", "Bring them along. They get the final say."], order: ["services", "gallery", "about", "steps", "reviews", "faq"],
  },
  {
    id: "shop", label: "Shop", match: /store|shop|boutique|florist|flower|gift|book|toy|jewel|cloth|furniture|\bmarket\b|thrift|vintage/, theme: look("market", "#264b3b", "#f0b429"), does: "", line: "", button: "Visit the shop",
    servicesHeading: "What you'll find", services: [], steps: [], questions: ["Do you take returns?", "Can I order by phone?", "Do you deliver?", "Is there parking?"], closing: ["Come and look around", "Call if you're after something in particular."], order: ["gallery", "services", "about", "reviews", "faq"], cover: true,
  },
  {
    id: "events", label: "Events and photography", match: /\bevent|party|wedding|photo|\bdj\b|venue|florals|entertain/, theme: look("market", "#5b2a4e", "#f3b199"), does: "Days worth remembering", line: "Tell us the date and what you have in mind.", button: "Check a date",
    servicesHeading: "What we do", services: [["Weddings", "From the first plan to the last song."], ["Birthdays and family", "Backyards, halls and everywhere between."], ["Company events", "Launches, lunches and holiday parties."]],
    steps: [["Tell us the date", "And roughly how many people."], ["Get a plan", "What we'd do and what it costs."], ["Enjoy it", "We handle the rest on the day."]], questions: ["How far ahead should I book?", "Do you take a deposit?", "How far do you travel?"], closing: ["Have a date in mind?", "Send it over and we'll tell you if it's free."], order: ["gallery", "services", "about", "steps", "reviews", "faq"], cover: true,
  },
  {
    id: "general", label: "Something else", match: /^$/, theme: look("market", "#27496d", "#f2a541"), does: "", line: "", button: "Get in touch", servicesHeading: "What we do", services: [], steps: [], questions: ["Which areas do you cover?", "How do I get a price?"], closing: ["Get in touch", "Tell us what you need and we'll take it from there."], order: VISIT,
  },
];

/** The category decides; the name is only used when the category says nothing useful. */
export function tradeFor(category: string | null, name = ""): Trade {
  const find = (s: string) => TRADES.find((t) => t.match.test(s.toLowerCase()) && s);
  return find(category ?? "") || find(name) || TRADES.at(-1)!;
}
export const tradeById = (id: string | undefined) => TRADES.find((t) => t.id === id) ?? null;
