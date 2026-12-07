// Talent & Expertise Inventory: every question option, copied 1:1 from the chapter's original form
// (Retail & Consumer Goods and Hospitality & Tourism appeared twice there; they are listed once here).
// Used by the soror chat (js/talent.js) and the officer Talent finder (js/talent-admin.js).
// To add or rename an option, edit the lists below. Answers already saved keep the old wording.
(function () {
const EMPLOYMENT = ["Employed full-time", "Employed part-time", "Self-employed / business owner", "Retired", "Student", "Between roles", "Other"];

// Professional fields → their specializations (all from the original form)
const PRO = {
  "Business & Management": { e: "💼", o: ["Strategy","Operations","Project Management","Human Resources","Finance","Marketing","Sales","Business Development","Entrepreneurship"] },
  "Healthcare": { e: "🩺", o: ["Nursing","Medicine","Public Health","Mental Health","Pharmacy","Allied Health","Health Education","Healthcare Administration"] },
  "Healthcare Administration": { e: "🏥", o: ["Clinical Operations","Practice Management","Health Information Management","Patient Experience","Revenue Cycle","Healthcare Compliance"] },
  "Education": { e: "🍎", o: ["Early Childhood Education","Elementary Education","Secondary Education","Higher Education","Curriculum Development","Instructional Design","Special Education","Educational Leadership"] },
  "Engineering": { e: "⚙️", o: ["Civil Engineering","Mechanical Engineering","Electrical Engineering","Software Engineering","Chemical Engineering","Biomedical Engineering","Industrial Engineering","Systems Engineering"] },
  "Technology": { e: "💻", o: ["Software Development","Data Science","Cybersecurity","Cloud Computing","IT Support","Network Administration","Product Management","UX/UI Design"] },
  "Information Security": { e: "🔐", o: ["Risk Management","Security Operations","Incident Response","Identity & Access Management","Security Awareness","Governance, Risk & Compliance"] },
  "Data & Business Intelligence": { e: "📊", o: ["Dashboarding","Reporting","Data Visualization","Business Intelligence","Data Governance","ETL/ELT"] },
  "Product & Design": { e: "🧩", o: ["Product Strategy","User Research","Interaction Design","Visual Design","Prototyping","Design Systems"] },
  "Law & Legal Services": { e: "⚖️", o: ["Attorney","Paralegal","Legal Research","Compliance","Contracts","Litigation Support","Family Law","Corporate Law","Criminal Law"] },
  "Creative Arts": { e: "🎨", o: ["Graphic Design","Photography","Videography","Writing","Editing","Music","Theater","Dance","Visual Arts"] },
  "Communications & Media": { e: "📣", o: ["Public Relations","Journalism","Broadcasting","Social Media","Content Strategy","Copywriting","Media Production","Advertising"] },
  "Science": { e: "🔬", o: ["Biology","Chemistry","Physics","Environmental Science","Research","Laboratory Science","Data Analysis"] },
  "STEM Research": { e: "🧪", o: ["Laboratory Management","Experimental Design","Data Modeling","Research Methods","Scientific Writing","Grant Research"] },
  "Mathematics & Analytics": { e: "📐", o: ["Statistics","Actuarial Science","Applied Mathematics","Data Analytics","Operations Research","Risk Analysis"] },
  "Social Sciences": { e: "🧠", o: ["Psychology","Sociology","Anthropology","Political Science","Economics","Social Work","Public Policy"] },
  "Public Service": { e: "🏛️", o: ["Government Administration","Policy Analysis","Nonprofit Management","Community Outreach","Public Affairs","Grant Writing","Program Management"] },
  "Nonprofit & Community Service": { e: "🤝", o: ["Fundraising","Volunteer Coordination","Community Engagement","Program Development","Advocacy","Donor Relations"] },
  "Environmental & Sustainability": { e: "🌱", o: ["Climate Action","Sustainability Strategy","Conservation","Renewable Energy","Environmental Policy","Waste Management"] },
  "Finance & Accounting": { e: "💰", o: ["Accounting","Auditing","Tax","Financial Planning","Banking","Investment Analysis","Payroll","Budgeting"] },
  "Human Resources": { e: "🧑‍💼", o: ["Recruiting","Talent Acquisition","Employee Relations","Training & Development","Compensation & Benefits","HR Operations","DEI"] },
  "Sales": { e: "📈", o: ["Inside Sales","Outside Sales","Account Management","Business-to-Business Sales","Business-to-Consumer Sales","Sales Operations","Lead Generation"] },
  "Marketing": { e: "✨", o: ["Brand Strategy","Digital Marketing","SEO","Email Marketing","Market Research","Product Marketing","Event Marketing"] },
  "Operations": { e: "🛠️", o: ["Supply Chain","Process Improvement","Quality Assurance","Logistics","Procurement","Facilities Management","Program Operations"] },
  "Supply Chain & Logistics": { e: "🚚", o: ["Inventory Management","Transportation","Warehouse Operations","Demand Planning","Vendor Management","Distribution"] },
  "Real Estate": { e: "🏠", o: ["Residential Real Estate","Commercial Real Estate","Property Management","Appraisal","Real Estate Development","Leasing"] },
  "Retail & Consumer Goods": { e: "🛍️", o: ["Merchandising","Retail Operations","Buyer/Buying","Category Management","Customer Experience","Brand Management"] },
  "Hospitality & Tourism": { e: "🏨", o: ["Hotel Management","Event Planning","Travel Services","Guest Services","Food & Beverage","Tourism Marketing"] },
  "Other Professional Areas": { e: "🌟", o: ["Consulting","Coaching","Training","Writing","Entrepreneurship","Research","Public Speaking"] },
};
const ATTORNEY = ["Business Law","Civil Litigation","Criminal Law","Employment Law","Estate Planning","Family Law","Immigration Law","Intellectual Property","Real Estate Law","Tax Law"];

const TECH = ["Microsoft Office","Google Workspace","Zoom","Slack","Canva","Adobe Creative Cloud","QuickBooks","Salesforce"];

// Talents beyond profession → details
const TALENT = {
  "Cooking": { e: "🍳", o: ["Recipe Development","Meal Planning","Catering","Meal Prep","Baking Techniques","Grilling","Vegetarian/Vegan Cooking","International Cuisine"] },
  "Baking": { e: "🧁", o: ["Cakes","Cookies","Bread","Pastry","Decorating","Gluten-Free Baking","Custom Orders","Recipe Testing"] },
  "Gardening": { e: "🌻", o: ["Flower Gardening","Vegetable Gardening","Indoor Plants","Landscape Design","Herb Gardening","Composting","Plant Care","Garden Planning"] },
  "Graphic Design": { e: "🖌️", o: ["Logo Design","Social Media Graphics","Flyers/Posters","Presentation Design","Branding","Photo Editing","Typography","Illustration"] },
  "Photography": { e: "📸", o: ["Portrait Photography","Event Photography","Editing/Retouching","Studio Lighting","Phone Photography","Product Photography","Photo Organization"] },
  "Event Decorating": { e: "🎈", o: ["Balloon Decor","Table Styling","Theme Planning","Centerpieces","Floral Arrangements","Backdrops","Signage","Setup/Teardown"] },
  "Music Performance": { e: "🎤", o: ["Singing","Piano","Guitar","Drums","Choir/Group Performance","DJing","Songwriting","Instrumental Ensemble"] },
  "Writing": { e: "✍️", o: ["Creative Writing","Copywriting","Editing/Proofreading","Blogging","Poetry","Grant Writing","Speech Writing","Journaling"] },
  "Public Speaking": { e: "🎙️", o: ["Presentations","Hosting/Emceeing","Workshop Facilitation","Debate","Storytelling","Spoken Word","Training Sessions","Panel Discussion"] },
  "Dance": { e: "💃", o: ["Hip Hop","Contemporary","Ballet","African Dance","Line Dancing","Choreography","Teaching Dance","Performance"] },
  "Crafts/DIY": { e: "🧵", o: ["Sewing","Knitting/Crochet","Painting","Home Decor","Woodworking","Jewelry Making","Paper Crafts","Upcycling"] },
  "Mentoring": { e: "🌱", o: ["Student Mentoring","Career Coaching","Peer Support","Academic Tutoring","Goal Setting","Resume Review","Interview Practice","Leadership Development"] },
  "Fitness Instruction": { e: "🏋🏾‍♀️", o: ["Yoga","Dance Fitness","Strength Training","Cardio Workouts","Stretching/Mobility","Group Classes","Personal Training","Wellness Coaching"] },
  "Language Translation": { e: "🌍", o: ["Spanish","French","German","Italian","Portuguese","Arabic","Chinese","American Sign Language"] },
};

const SHARE = ["Mentoring members","Leading a workshop or training","Serving on a committee or task force","Speaking at chapter events","Volunteering for service projects","Assisting with planning or logistics","One-on-one coaching","Providing behind-the-scenes support"];


// Every pick as a flat list (saved in the "tags" column; also what the Talent finder searches)
function tagsOf(a) {
  const out = [];
  const add = x => { if (x && !out.includes(x)) out.push(x); };
  Object.entries(a.professional || {}).forEach(([f, list]) => { add(f); list.forEach(add); });
  (a.attorneyAreas || []).forEach(add);
  (a.tech || []).forEach(add);
  Object.entries(a.talents || {}).forEach(([t, list]) => { add(t); list.forEach(add); });
  return out;
}

// The pink "talent card" for one saved row. opts.mark = search words to highlight.
function card(row, opts = {}) {
  const a = row.answers || {};
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const words = (opts.mark || '').toLowerCase().split(/\s+/).filter(w => w.length > 1);
  const tagEl = (text, cls) => {
    const t = mk('span', 'tl-tag' + (cls ? ' ' + cls : ''));
    const low = text.toLowerCase(); let hit = -1, len = 0;
    for (const w of words) { const i = low.indexOf(w); if (i >= 0) { hit = i; len = w.length; break; } }
    if (hit < 0) t.textContent = text;
    else t.append(text.slice(0, hit), mk('mark', null, text.slice(hit, hit + len)), text.slice(hit + len));
    return t;
  };
  const group = (title, list, cls) => {
    if (!list || !list.length) return;
    c.append(mk('h4', null, title));
    const w = mk('div', 'tl-tags'); list.forEach(x => w.append(tagEl(x, cls))); c.append(w);
  };
  const c = mk('div', 'tl-card');
  c.append(mk('h3', null, row.full_name || ''));
  c.append(mk('p', 'tl-meta', [row.email, row.phone, row.employment].filter(Boolean).join(' \u00b7 ')));
  Object.entries(a.professional || {}).forEach(([f, list]) => group((PRO[f] ? PRO[f].e + ' ' : '') + f, list.length ? list : [f], 'green'));
  group('\u2696\ufe0f Areas of law', a.attorneyAreas, 'green');
  if (a.certifications) { c.append(mk('h4', null, 'Licenses & certifications')); c.append(mk('p', null, a.certifications)); }
  group('Tech & software', a.tech, 'green');
  Object.entries(a.talents || {}).forEach(([t, list]) => group((TALENT[t] ? TALENT[t].e + ' ' : '\ud83c\udf1f ') + t, list.length ? list : [t]));
  group('Happy to help by', row.share_ways);
  if (row.opportunities) { c.append(mk('h4', null, 'Would love to help with')); c.append(mk('p', null, row.opportunities)); }
  if (row.anything_else) { c.append(mk('h4', null, 'Anything else')); c.append(mk('p', null, row.anything_else)); }
  if (row.updated_at) c.append(mk('p', 'tl-meta', 'Last updated ' + new Date(row.updated_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })));
  return c;
}

window.RCO_TALENT = { EMPLOYMENT, PRO, ATTORNEY, TECH, TALENT, SHARE, tagsOf, card };
})();
