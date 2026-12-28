export interface LegalSection { heading: string; body: string[] }

export const LEGAL_PAGES: Record<string, { title: string; updated: string; intro: string; sections: LegalSection[] }> = {
  terms: {
    title: "Terms of Service",
    updated: "December 28, 2026",
    intro: "Welcome to AintFlix. These Terms explain what AintFlix is, what you may do with it, and the limits of the service. Please read them carefully. If you do not agree, do not create an account or use AintFlix.",
    sections: [
      { heading: "1. What AintFlix is", body: [
        "AintFlix is a streaming experience and catalog application. It helps you discover movies, series, and anime, keep a watchlist and custom lists, see recommendations, and play official trailers and legally free, open-license preview streams where available.",
        "AintFlix does not host, upload, or provide pirated movies or television shows, and it does not offer free access to copyrighted titles that require a licence. If an operator connects a licensed playback source, playback is provided under that licence and its own terms. Titles shown in the catalog are for discovery; being listed does not mean the full title is available to stream on AintFlix.",
        "Metadata and artwork may be provided by TMDB when the operator has configured it. This product uses the TMDB API but is not endorsed or certified by TMDB."
      ]},
      { heading: "2. Eligibility and age modes", body: [
        "You must provide accurate information when you sign up, including your date of birth. AintFlix uses your self-declared date of birth for age-gating. This is not government identity verification, and we do not check identity documents.",
        "Age modes work as follows: accounts under 13 see a kids-only catalog; accounts aged 13 to 17 do not see mature or adult content; accounts aged 18 and over may access the full catalog, including the adult and mature section. Changing the date of birth or age mode on an account requires the account password.",
        "A parent or guardian is responsible for supervising a child's use and for any account they create or allow a child to use. If you are under the age of majority where you live, use AintFlix only with permission from a parent or guardian."
      ]},
      { heading: "3. Your account", body: [
        "You are responsible for keeping your password secret and for all activity under your account. Use a strong, unique password and tell us promptly if you believe your account has been accessed without permission.",
        "You may not share an account in a way that defeats age-gating, create an account with false age information to access restricted content, or use another person's account without their permission. We may suspend accounts that appear to be compromised until ownership is confirmed."
      ]},
      { heading: "4. Acceptable use", body: [
        "You agree not to misuse AintFlix. That includes attempting to bypass age-gating, authentication, captcha, or rate limits; scraping or bulk-downloading the catalog; interfering with the service or its security; uploading unlawful content; harassing other users; or using AintFlix to infringe anyone's intellectual property or privacy rights.",
        "You also agree not to reverse-engineer the service except where the law expressly permits it, and not to use automated tools in a way that places an unreasonable load on our infrastructure."
      ]},
      { heading: "5. Content, trailers, and intellectual property", body: [
        "Movie and series titles, artwork, trailers, and trademarks belong to their respective owners. AintFlix claims no ownership of third-party content shown in the catalog. Trailers and preview streams remain the property of their rights holders and are shown only where we believe we have the right to show them, or where they are legally free or open-licensed.",
        "The AintFlix name, interface, and original code and design are protected by intellectual property law. These Terms do not grant you any right to copy or reuse them except as allowed by any open-source licence that applies to the code repository.",
        "If you believe content on AintFlix infringes your copyright, please follow the procedure on our DMCA page."
      ]},
      { heading: "6. Subscriptions and payments", body: [
        "AintFlix does not currently sell subscriptions and does not take payment through the app. Any plan, price, or subscription wording shown in a demonstration or placeholder screen is illustrative only and does not create a charge or a paid entitlement.",
        "If paid plans are introduced later, the price, billing period, renewal, cancellation, and refund terms will be shown before you pay and will form part of these Terms or a separate subscription agreement."
      ]},
      { heading: "7. Availability and changes to the service", body: [
        "We aim to keep AintFlix available and accurate, but catalog entries, trailers, previews, and features may change, be corrected, or be removed at any time, including because a licence or data source changes. We do not guarantee that any particular title or feature will remain available.",
        "We may update, suspend, or discontinue parts of the service for maintenance, security, legal, or operational reasons. Where a change materially affects you, we will try to give reasonable notice in the app or by email."
      ]},
      { heading: "8. Disclaimer of warranties", body: [
        "AintFlix is provided on an as-is and as-available basis. To the fullest extent permitted by law, we disclaim warranties of merchantability, fitness for a particular purpose, accuracy of catalog metadata, and uninterrupted or error-free operation.",
        "Recommendations, Top 10 lists, and ratings are informational. They are not a promise that you will enjoy a title or that age ratings shown in metadata are complete or correct for your household. Always check a title yourself before allowing a child to watch it."
      ]},
      { heading: "9. Limitation of liability", body: [
        "To the fullest extent permitted by law, AintFlix and its operators will not be liable for indirect, incidental, special, consequential, or punitive damages, or for loss of data, profits, or goodwill arising from your use of the service.",
        "Nothing in these Terms limits liability that cannot be limited by law, including liability for fraud or for death or personal injury caused by negligence where such exclusion is not permitted."
      ]},
      { heading: "10. Suspension and termination", body: [
        "You may stop using AintFlix and delete your account at any time from Settings. We may suspend or terminate an account that breaches these Terms, creates a security or legal risk, or is used to evade age restrictions. Where practical, we will explain the reason and how to appeal.",
        "On termination, your right to use AintFlix ends. Sections that by their nature should survive, including intellectual property, disclaimers, and liability limits, will continue to apply."
      ]},
      { heading: "11. Changes to these Terms", body: [
        "We may update these Terms as the product and the law change. The updated date at the top of this page shows when they last changed. If a change is material, we will provide notice in the app or by email, and continued use after the effective date means you accept the updated Terms."
      ]},
      { heading: "12. Governing law and contact", body: [
        "These Terms are governed by the laws of [Jurisdiction], without regard to conflict-of-laws rules, except that mandatory consumer protections in your country of residence continue to apply.",
        "Questions about these Terms: legal@aintflix.example. This address is a placeholder until the operator publishes a monitored contact address."
      ]},
    ],
  },
  privacy: {
    title: "Privacy Policy",
    updated: "December 28, 2026",
    intro: "This Privacy Policy explains what personal data AintFlix collects, why, how long we keep it, and the choices you have. We collect only what we need to run accounts, age modes, recommendations, and security.",
    sections: [
      { heading: "1. Who is responsible for your data", body: [
        "The operator of this AintFlix deployment is the data controller for account and usage data. Contact privacy@aintflix.example for privacy questions. This address is a placeholder until the operator publishes a monitored contact address.",
        "AintFlix is a catalog and preview experience. We do not host pirated films, and watching a trailer or preview does not require us to collect payment data. This product uses the TMDB API but is not endorsed or certified by TMDB."
      ]},
      { heading: "2. Data we collect", body: [
        "Account data: your name, email address, date of birth (used only for age-gating), and a bcrypt-hashed password. We never store your password in plaintext and we cannot read it back.",
        "Preferences and activity: display and playback preferences, watch history, watchlist and My List entries, custom lists, ratings, and similar in-app choices. This data powers resume, recommendations, and your lists.",
        "Device, log, and security data: IP address, browser and device type, timestamps, pages and API requests, captcha results, and login attempts including failed attempts. We use this to secure accounts, enforce lockout after repeated failed logins, and diagnose errors.",
        "Cookies and similar storage: a session cookie to keep you signed in, preference storage, and a captcha provider cookie where captcha is enabled. See the Cookie Policy for detail."
      ]},
      { heading: "3. Why we use your data", body: [
        "We use account data to create and secure your account and to apply the correct age mode. We use preferences and activity to show your lists, continue-watching row, and explainable recommendations. We use log and login-attempt data to prevent abuse, brute-force attacks, and fraud.",
        "We do not sell your personal data. We do not use your watch history for third-party advertising, and AintFlix has no advertising trackers by default."
      ]},
      { heading: "4. Legal bases", body: [
        "Where GDPR-style law applies, we rely on: contract, to provide the account and features you request; legitimate interests, for security, abuse prevention, and improving the catalog experience; consent, where you choose optional preferences or cookies that require it; and legal obligation, where we must keep or disclose records by law.",
        "You may withdraw consent at any time where consent is the basis. Withdrawing consent does not affect processing that already happened lawfully."
      ]},
      { heading: "5. Sharing", body: [
        "We share data only with service providers that help us run AintFlix, such as hosting, database, and captcha providers, and only to the extent they need it to provide their service. Examples include a cloud host, a managed Postgres provider such as Neon or Supabase, and Cloudflare Turnstile if captcha is configured.",
        "Metadata requests to TMDB, when configured, are made by the server and do not include your account password or watch history. We may disclose data if required by law, to protect users or the service, or as part of a merger or acquisition, with notice where the law allows."
      ]},
      { heading: "6. Retention", body: [
        "We keep account and activity data while your account is active. Security logs and login-attempt records are kept for a limited period needed to detect abuse, then deleted or aggregated. If you delete your account, we delete or anonymise your personal data within a reasonable period, except records we must keep by law or for security investigations.",
        "Demo or seeded accounts may be reset periodically by the operator. Do not store anything important in a shared demo account."
      ]},
      { heading: "7. Your rights and choices", body: [
        "Depending on where you live, you may have rights to access, correct, export, restrict, object to, or delete your personal data, and to complain to a data protection authority.",
        "In Settings you can review your profile, export your data, clear watch history, and delete your account. For anything Settings does not cover, contact privacy@aintflix.example and we will respond within the time required by applicable law."
      ]},
      { heading: "8. Children", body: [
        "Accounts under 13 are limited to a kids-only catalog, and accounts aged 13 to 17 cannot access mature content. Age is based on the self-declared date of birth; we do not collect government identity documents for age checks.",
        "A parent or guardian should supervise a child's account and can contact us to review or delete a child's data. If we learn that data was collected from a child without appropriate permission, we will delete it."
      ]},
      { heading: "9. Security", body: [
        "We protect accounts with bcrypt password hashing, httpOnly session cookies, captcha on sensitive forms where configured, login lockout after repeated failures, and access controls on our database and hosting. No system is perfectly secure, so use a unique password and keep your device updated.",
        "If a data breach affects your personal data, we will notify you and regulators where the law requires it."
      ]},
      { heading: "10. International transfers", body: [
        "Our hosting, database, and captcha providers may process data in countries other than yours. Where required, we rely on appropriate safeguards such as standard contractual clauses or an adequacy decision."
      ]},
      { heading: "11. Changes and contact", body: [
        "We will update this policy when our practices change and show the new date at the top of this page. Material changes will be highlighted in the app or by email.",
        "Privacy questions or requests: privacy@aintflix.example."
      ]},
    ],
  },
  cookies: {
    title: "Cookie Policy",
    updated: "December 28, 2026",
    intro: "AintFlix uses a small number of cookies and similar browser storage to keep you signed in, remember preferences, and stop bots. We do not use advertising trackers by default.",
    sections: [
      { heading: "1. What cookies are", body: [
        "Cookies are small text files a website stores in your browser. Similar technologies include local storage, which AintFlix may use for non-sensitive interface preferences. This page covers both."
      ]},
      { heading: "2. Essential session cookie", body: [
        "When you sign in, we set an essential, httpOnly session cookie so the server knows which account is making each request and can apply your age mode. Without it, sign-in, My List, watch history, and Settings cannot work.",
        "The session cookie is not used for advertising and is cleared or expires when you sign out or the session ends."
      ]},
      { heading: "3. Preference cookie and storage", body: [
        "We may store preferences such as theme, layout density, subtitle or audio choices, spatial-audio toggle, and dismissed banners in a preference cookie or local storage. These remember how you like AintFlix to look and sound on this device.",
        "Preference storage stays on your device unless the same preference is also saved to your account in Settings."
      ]},
      { heading: "4. Captcha provider cookie", body: [
        "If the operator enables Cloudflare Turnstile or a similar captcha, that provider may set its own cookie to tell humans from bots and to assess risk on sign-up and login forms. That cookie is governed by the provider's own privacy and cookie policies.",
        "If no captcha provider is configured, AintFlix falls back to a built-in check and no third-party captcha cookie is set."
      ]},
      { heading: "5. What we do not use", body: [
        "By default AintFlix sets no advertising cookies, no cross-site tracking pixels, and no third-party analytics trackers. If an operator adds analytics later, this policy and any consent banner must be updated before those tools are enabled."
      ]},
      { heading: "6. How to control cookies", body: [
        "You can block or delete cookies in your browser settings. Blocking the essential session cookie will prevent sign-in. Deleting preference storage will reset interface choices on this device. You can also clear watch history and delete your account in Settings.",
        "Most browsers let you block third-party cookies while allowing first-party cookies, which keeps AintFlix working while limiting the captcha provider cookie where possible."
      ]},
      { heading: "7. Changes and contact", body: [
        "We will update this page if the cookies we use change. The updated date at the top shows the latest version.",
        "Questions: privacy@aintflix.example."
      ]},
    ],
  },
  dmca: {
    title: "DMCA & Copyright Policy",
    updated: "December 28, 2026",
    intro: "AintFlix respects copyright. This page explains how rights holders can report allegedly infringing material and how account holders can respond. AintFlix does not host copyrighted films; it shows catalog metadata, official trailers, and legally free or open-license previews, or a licensed source the operator connects.",
    sections: [
      { heading: "1. Our position on copyright", body: [
        "AintFlix is a discovery and preview experience, not a pirate streaming service. We do not upload or host unauthorised copies of movies or shows. Metadata and artwork may come from TMDB when configured. This product uses the TMDB API but is not endorsed or certified by TMDB.",
        "If you find a trailer, preview, image, or catalog entry you believe infringes your rights, tell us and we will review it promptly."
      ]},
      { heading: "2. Sending a takedown notice", body: [
        "Send notices to dmca@aintflix.example. This address is a placeholder until the operator publishes a monitored designated-agent address and, where required, registers it with the U.S. Copyright Office.",
        "To help us act quickly, include everything listed in the next section. Incomplete notices may delay removal while we ask for the missing information."
      ]},
      { heading: "3. Required elements of a notice", body: [
        "Your notice should include: your full name and contact details; identification of the copyrighted work you claim is infringed; the exact URL or location of the material on AintFlix; a statement that you have a good-faith belief the use is not authorised by the copyright owner, its agent, or the law; a statement, under penalty of perjury, that the information in your notice is accurate and that you are the owner or authorised to act for the owner; and your physical or electronic signature."
      ]},
      { heading: "4. What happens next", body: [
        "We review valid notices, remove or disable access to the identified material where appropriate, and notify the affected account holder where we have their contact details. Because AintFlix generally links or embeds previews rather than hosting films, removal may mean deleting a catalog entry, trailer link, or artwork from our index.",
        "Knowingly submitting a false notice may result in liability under Section 512(f) of the DMCA and similar laws."
      ]},
      { heading: "5. Counter-notice", body: [
        "If your material was removed and you believe it was a mistake or misidentification, you may send a counter-notice to dmca@aintflix.example including: your name, address, and phone number; identification of the removed material and where it appeared; a statement under penalty of perjury that you have a good-faith belief the material was removed by mistake or misidentification; a statement that you consent to the jurisdiction of the federal district court for your address (or, if outside the United States, for [Jurisdiction]) and will accept service from the original complainant; and your physical or electronic signature.",
        "We may restore material after the statutory waiting period unless the complainant tells us they have filed a court action."
      ]},
      { heading: "6. Repeat infringer policy", body: [
        "Accounts that repeatedly infringe copyright, or that repeatedly attempt to use AintFlix to distribute infringing material, will be suspended or terminated. We consider valid notices, court orders, and clear evidence of infringement when applying this policy."
      ]},
      { heading: "7. Other intellectual property", body: [
        "For trademark or other rights complaints that are not copyright, contact legal@aintflix.example with the same identifying detail so we can route your complaint correctly."
      ]},
    ],
  },
  about: {
    title: "About AintFlix",
    updated: "December 28, 2026",
    intro: "AintFlix is a premium, Netflix-style streaming experience for discovering movies, series, and anime — with honest playback, age-aware catalogs, and recommendations you can understand.",
    sections: [
      { heading: "What AintFlix is", body: [
        "AintFlix brings together a cinematic home screen, Top 10 rows, search, an anime hub with sub and dub browsing, My List and custom lists, watch history with continue-watching, and settings that let you personalise the interface.",
        "It is built as a modern web app that works on desktop and mobile and can be installed as a PWA, so it feels like a streaming service while remaining a catalog and preview experience."
      ]},
      { heading: "Honest playback and licensing", body: [
        "AintFlix does not host or provide pirated movies. Playback is official trailers and legally free, open-license preview streams, or a licensed source the operator connects under its own licence.",
        "That honesty matters: a title appearing in the catalog means you can discover it, save it, rate it, and watch its trailer or preview here. It does not mean AintFlix has the rights to stream the full film for free. Where a licensed source is connected, the operator is responsible for holding those rights."
      ]},
      { heading: "Age-aware by design", body: [
        "Your date of birth sets your age mode. Under-13 accounts see a kids-only catalog, 13 to 17 accounts never see mature content, and 18+ accounts can open the full catalog including the mature section. Changing age details requires the account password, and kids mode can be protected with a PIN where enabled."
      ]},
      { heading: "Recommendations you can understand", body: [
        "Recommendations are scored from your ratings, watch history, lists, and favourite genres, and each row explains why a title was picked, for example because you rated a similar title highly. There is no opaque advertising profile behind the rows, and clearing your history resets the signals."
      ]},
      { heading: "Anime hub", body: [
        "The anime section groups series by sub and dub availability where metadata provides it, supports Crunchylist-style custom lists for tracking what you are watching, and keeps anime recommendations separate enough to stay useful without hiding them from the main catalog."
      ]},
      { heading: "Spatial audio and Dolby Atmos", body: [
        "AintFlix includes a spatial-audio enhancement that widens and clarifies sound in the browser using Web Audio processing. It can make trailers and previews feel more immersive on headphones and laptop speakers.",
        "True Dolby Atmos passthrough depends on your device, browser, connected audio equipment, and licensed Atmos content from the playback source. AintFlix does not claim that browser enhancement alone is certified Dolby Atmos decoding."
      ]},
      { heading: "Data and attribution", body: [
        "When configured, catalog metadata and artwork come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Without TMDB keys, AintFlix runs on a built-in seed catalog so the experience still works for demos and development.",
        "Your account data stays yours: export it or delete your account at any time in Settings. We do not sell personal data and we run no advertising trackers by default."
      ]},
      { heading: "Built in the open", body: [
        "AintFlix is developed as an open codebase with documented architecture, environment setup, and handoff notes for other developers and AI agents. Operators must still obtain their own licences for any commercial playback and have the legal pages reviewed before a commercial launch."
      ]},
    ],
  },
  help: {
    title: "Help & FAQ",
    updated: "December 28, 2026",
    intro: "Answers to common questions about accounts, age modes, recommendations, lists, anime, audio, and your data. Still stuck? Contact details are in the Terms and Privacy pages.",
    sections: [
      { heading: "Creating an account and signing in", body: [
        "Choose Sign up, enter your name, email, date of birth, and a strong password, and complete the captcha check. Your date of birth sets your age mode, so enter it accurately. Sign in with the same email and password; use Sign out in the profile menu on shared devices.",
        "A shared demo account may be provided for evaluation. Anything saved in a demo account can be seen or reset by others, so create your own account for personal lists and history."
      ]},
      { heading: "I am locked out after failed logins", body: [
        "After 5 failed login attempts, AintFlix temporarily locks further attempts for that account to stop password guessing. Wait for the lockout period shown on screen, check that caps lock is off, and try again with the correct password.",
        "If you still cannot sign in, contact the operator. Never share your password with anyone claiming to unlock your account."
      ]},
      { heading: "Age modes, kids mode, and PIN", body: [
        "Under-13 accounts see a kids-only catalog. Accounts aged 13 to 17 see the general catalog without mature or adult titles. Accounts aged 18 and over can access the full catalog, including the adult and mature section.",
        "Age is based on the self-declared date of birth, not government ID. Changing the date of birth requires the account password. Where a kids PIN is enabled, a parent sets a PIN that must be entered to leave kids mode or change age-related settings."
      ]},
      { heading: "Why am I seeing this recommendation?", body: [
        "Rows are scored from signals you create: titles you rated, finished, saved to My List or a custom list, and genres you watch often, balanced with popularity and Top 10 trends. Labels such as Because you watched or More like this show the main reason.",
        "Rate more titles and keep your lists tidy for sharper rows. Clearing watch history in Settings removes history-based signals."
      ]},
      { heading: "Watch history and continue watching", body: [
        "Playing a trailer or preview adds the title to your watch history and, where progress is tracked, to Continue Watching. Open History to review or remove individual entries, or clear all history in Settings.",
        "History is private to your account, is used for recommendations, and is included when you export your data."
      ]},
      { heading: "My List and custom lists", body: [
        "Use the plus or My List button on any title to save it for later. Custom lists let you group titles your way, for example Weekend anime or Family night, and the anime hub supports Crunchylist-style tracking lists. Rename or delete lists from My List; deleting a list does not delete the titles from the catalog."
      ]},
      { heading: "Anime sub and dub", body: [
        "In the anime hub, filter by Sub or Dub where metadata provides language information. Availability labels describe the catalog metadata and any connected licensed source; a trailer may only exist in one language even when a series was dubbed.",
        "If a label looks wrong, it usually comes from the upstream metadata. Operators can correct seed data or refresh TMDB metadata when configured."
      ]},
      { heading: "Spatial audio and Dolby Atmos", body: [
        "Turn Spatial Audio on in Settings or the player to widen sound in the browser, especially on headphones. It is an enhancement for trailers and previews, not certified Dolby Atmos decoding.",
        "True Atmos passthrough needs a compatible device, browser, audio equipment, and licensed Atmos content from the playback source. If sound is distorted, turn spatial audio off and check your device output settings."
      ]},
      { heading: "What can I actually play?", body: [
        "You can play official trailers and legally free, open-license preview streams, or content from a licensed source the operator has connected. AintFlix does not host pirated movies, so a catalog listing alone does not mean the full film streams here for free."
      ]},
      { heading: "Export or delete my data", body: [
        "Open Settings to export your account data, including profile, preferences, lists, ratings, and watch history, or to delete your account permanently. Deletion removes your personal data within a reasonable period, apart from limited security or legal records described in the Privacy Policy.",
        "Export before deleting if you want to keep your lists. Account deletion cannot be undone."
      ]},
      { heading: "Customisation and mobile use", body: [
        "Settings let you adjust theme, layout, playback, subtitle, and audio preferences. On mobile, use the bottom navigation, and install AintFlix as a PWA from your browser menu for an app-like icon and full-screen experience."
      ]},
    ],
  },
};
