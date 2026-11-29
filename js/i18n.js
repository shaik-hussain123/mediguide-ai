/**
 * @file UI translations: English, Hindi, Tamil, Bengali and Kannada (SRS §12.3 multi-language).
 * Only interface text is translated. Medicine facts stay in English (see README): translations of
 * medical content need clinical review. MediChat answers in the chosen language.
 * Translations were drafted by the developer's tooling and need native-speaker review before release.
 */
import * as store from './utils/storage.js';
import { KEYS } from './config.js';

export const LANGS = {
  en: { native: 'English', speech: 'en-IN', aiName: 'English' },
  hi: { native: 'हिन्दी', speech: 'hi-IN', aiName: 'Hindi' },
  ta: { native: 'தமிழ்', speech: 'ta-IN', aiName: 'Tamil' },
  bn: { native: 'বাংলা', speech: 'bn-IN', aiName: 'Bengali' },
  kn: { native: 'ಕನ್ನಡ', speech: 'kn-IN', aiName: 'Kannada' },
  te: { native: 'తెలుగు', speech: 'te-IN', aiName: 'Telugu' },
  ml: { native: 'മലയാളം', speech: 'ml-IN', aiName: 'Malayalam' },
  mr: { native: 'मराठी', speech: 'mr-IN', aiName: 'Marathi' },
  gu: { native: 'ગુજરાતી', speech: 'gu-IN', aiName: 'Gujarati' },
};
const ORDER = ['en', 'hi', 'ta', 'bn'];

// key: [English, Hindi, Tamil, Bengali]
const D = {
  elderly: ['Elderly Mode', 'बुज़ुर्ग मोड', 'முதியோர் முறை', 'বয়স্ক মোড'],
  about: ['About', 'परिचय', 'பற்றி', 'পরিচিতি'],
  settings: ['Settings', 'सेटिंग्स', 'அமைப்புகள்', 'সেটিংস'],
  admin: ['Admin', 'एडमिन', 'நிர்வாகி', 'অ্যাডমিন'],
  login: ['Login', 'लॉगिन', 'உள்நுழை', 'লগইন'],
  voiceMode: ['Voice Mode', 'वॉइस मोड', 'குரல் முறை', 'ভয়েস মোড'],
  install: ['Install App', 'ऐप इंस्टॉल करें', 'செயலியை நிறுவு', 'অ্যাপ ইনস্টল করুন'],
  tabMedicine: ['Medicine', 'दवा', 'மருந்து', 'ওষুধ'],
  tabScanner: ['Image Scanner', 'इमेज स्कैनर', 'படம் ஸ்கேனர்', 'ইমেজ স্ক্যানার'],
  tabRx: ['Prescription', 'पर्चा', 'மருந்துச்சீட்டு', 'প্রেসক্রিপশন'],
  tabCare: ['Doctor', 'डॉक्टर', 'மருத்துவர்', 'ডাক্তার'],
  tabReminders: ['Reminders', 'रिमाइंडर', 'நினைவூட்டல்கள்', 'রিমাইন্ডার'],
  tabClinic: ['Nearby Clinics', 'आस-पास के क्लिनिक', 'அருகில் கிளினிக்குகள்', 'আস-পাশের ক্লিনিক'],
  tabTracker: ['Medication Tracker', 'दवा ट्रैकर', 'மருந்து திரக்கி', 'ওষুধ ট্র্যাকার'],
  bannerLead: ['Medical Disclaimer:', 'चिकित्सा अस्वीकरण:', 'மருத்துவ மறுப்பு:', 'চিকিৎসা দাবিত্যাগ:'],
  bannerBody: ["MediGuide AI provides information only. It does not replace a doctor's prescription. Verify product approval and regulatory status from the current pack and official sources.",
    'MediGuide AI केवल जानकारी देता है। यह डॉक्टर के पर्चे का विकल्प नहीं है। उत्पाद की मंज़ूरी और नियामक स्थिति की पुष्टि वर्तमान पैक और आधिकारिक स्रोतों से करें।',
    'MediGuide AI தகவல்களை மட்டுமே வழங்குகிறது. இது மருத்துவரின் மருந்துச்சீட்டுக்கு மாற்றாகாது. மருந்தின் அனுமதி மற்றும் ஒழுங்குமுறை நிலையை தற்போதைய பொதி மற்றும் அதிகாரப்பூர்வ ஆதாரங்களில் சரிபார்க்கவும்.',
    'MediGuide AI শুধুমাত্র তথ্য দেয়। এটি ডাক্তারের প্রেসক্রিপশনের বিকল্প নয়। পণ্যের অনুমোদন ও নিয়ন্ত্রক অবস্থা বর্তমান প্যাকেট এবং সরকারি সূত্র থেকে যাচাই করুন।'],
  medInfo: ['Medicine Information', 'दवा की जानकारी', 'மருந்து தகவல்', 'ওষুধের তথ্য'],
  searchPlaceholder: ['Search by name, company, category or symptom…', 'नाम, कंपनी, श्रेणी या लक्षण से खोजें…', 'பெயர், நிறுவனம், வகை அல்லது அறிகுறி மூலம் தேடுங்கள்…', 'নাম, কোম্পানি, বিভাগ বা উপসর্গ দিয়ে খুঁজুন…'],
  searchBtn: ['Search', 'खोजें', 'தேடு', 'খুঁজুন'],
  filter: ['Filter:', 'फ़िल्टर:', 'வடிகட்டு:', 'ফিল্টার:'],
  allCategories: ['All Categories', 'सभी श्रेणियाँ', 'அனைத்து வகைகள்', 'সব বিভাগ'],
  manufacturers: ['Manufacturers', 'निर्माता कंपनियाँ', 'உற்பத்தியாளர்கள்', 'প্রস্তুতকারক'],
  buyOnline: ['Buy Online (Verified Pharmacies)', 'ऑनलाइन खरीदें (सत्यापित फ़ार्मेसी)', 'ஆன்லைனில் வாங்க (சரிபார்க்கப்பட்ட மருந்தகங்கள்)', 'অনলাইনে কিনুন (যাচাইকৃত ফার্মেসি)'],
  chatPlaceholder: ['Ask about dosage, side effects, interactions…', 'खुराक, दुष्प्रभाव, इंटरैक्शन के बारे में पूछें…', 'அளவு, பக்க விளைவுகள், இடைவினைகள் பற்றி கேளுங்கள்…', 'ডোজ, পার্শ্বপ্রতিক্রিয়া, মিথস্ক্রিয়া সম্পর্কে জিজ্ঞাসা করুন…'],
  qSide: ['Side Effects', 'दुष्प्रभाव', 'பக்க விளைவுகள்', 'পার্শ্বপ্রতিক্রিয়া'],
  qDose: ['Dosage', 'खुराक', 'அளவு', 'ডোজ'],
  qInter: ['Interactions', 'इंटरैक्शन', 'இடைவினைகள்', 'মিথস্ক্রিয়া'],
  qPreg: ['Pregnancy', 'गर्भावस्था', 'கர்ப்பம்', 'গর্ভাবস্থা'],
  qElder: ['Elderly Dose', 'बुज़ुर्गों की खुराक', 'முதியோர் அளவு', 'বয়স্কদের ডোজ'],
  welcomeTitle: ['Hello! I am MediChat.', 'नमस्ते! मैं MediChat हूँ।', 'வணக்கம்! நான் MediChat.', 'নমস্কার! আমি MediChat।'],
  welcome1: ['Ask about a medicine: uses, dosage, side effects, interactions.', 'किसी दवा के बारे में पूछें: उपयोग, खुराक, दुष्प्रभाव, इंटरैक्शन।', 'மருந்து பற்றி கேளுங்கள்: பயன்கள், அளவு, பக்க விளைவுகள், இடைவினைகள்.', 'ওষুধ সম্পর্কে জিজ্ঞাসা করুন: ব্যবহার, ডোজ, পার্শ্বপ্রতিক্রিয়া, মিথস্ক্রিয়া।'],
  welcome2: ['Attach a photo of a tablet strip or box (or a voice or video clip) and I will describe it.', 'टेबलेट की पट्टी या डिब्बे की फ़ोटो (या आवाज़/वीडियो) भेजें, मैं उसका वर्णन करूँगा।', 'மாத்திரை அட்டை அல்லது பெட்டியின் புகைப்படத்தை (அல்லது குரல்/வீடியோ) இணையுங்கள், நான் விவரிக்கிறேன்.', 'ট্যাবলেটের স্ট্রিপ বা বাক্সের ছবি (বা ভয়েস/ভিডিও) যোগ করুন, আমি বর্ণনা দেব।'],
  welcome3: ['I give information only. I cannot prescribe or change your dose.', 'मैं केवल जानकारी देता हूँ। मैं दवा नहीं लिख सकता और खुराक नहीं बदल सकता।', 'நான் தகவல் மட்டுமே தருகிறேன். மருந்து பரிந்துரைக்கவோ அளவை மாற்றவோ முடியாது.', 'আমি শুধু তথ্য দিই। আমি ওষুধ লিখে দিতে বা ডোজ বদলাতে পারি না।'],
  disclaimer: ['This is informational only. Consult a doctor.', 'यह केवल जानकारी के लिए है। कृपया डॉक्टर से सलाह लें।', 'இது தகவலுக்காக மட்டுமே. மருத்துவரை அணுகவும்.', 'এটি শুধুমাত্র তথ্যের জন্য। অনুগ্রহ করে ডাক্তারের পরামর্শ নিন।'],
  aiReady: ['AI ready', 'AI तैयार है', 'AI தயார்', 'AI প্রস্তুত'],
  aiNotSet: ['AI not set up', 'AI सेट नहीं है', 'AI அமைக்கப்படவில்லை', 'AI সেট করা নেই'],
  listen: ['Listen', 'सुनें', 'கேளுங்கள்', 'শুনুন'],
  cdsco: ['CDSCO Approved', 'CDSCO अनुमोदित', 'CDSCO அங்கீகரிக்கப்பட்டது', 'CDSCO অনুমোদিত'],
  rxBadge: ['Prescription (Rx)', 'पर्चे से (Rx)', 'மருந்துச்சீட்டு (Rx)', 'প্রেসক্রিপশন (Rx)'],
  otc: ['OTC', 'बिना पर्चे', 'OTC', 'OTC'],
  manufacturer: ['Manufacturer', 'निर्माता', 'உற்பத்தியாளர்', 'প্রস্তুতকারক'],
  strength: ['Strength', 'ताकत', 'வீரியம்', 'শক্তি'],
  category: ['Category', 'श्रेणी', 'வகை', 'বিভাগ'],
  ageGroup: ['Age group', 'आयु वर्ग', 'வயது பிரிவு', 'বয়স গোষ্ঠী'],
  commonlyUsed: ['Commonly used for', 'आमतौर पर इसके लिए उपयोग', 'பொதுவாக இதற்குப் பயன்படுகிறது', 'সাধারণত যে কারণে ব্যবহৃত হয়'],
  howToTake: ['How to take it', 'इसे कैसे लें', 'எப்படி எடுத்துக்கொள்வது', 'কীভাবে নেবেন'],
  perDose: ['per dose', 'प्रति खुराक', 'ஒரு அளவுக்கு', 'প্রতি ডোজে'],
  child: ['Child', 'बच्चा', 'குழந்தை', 'শিশু'],
  adult: ['Adult', 'वयस्क', 'பெரியவர்', 'প্রাপ্তবয়স্ক'],
  senior: ['Senior 60+', 'वरिष्ठ 60+', 'முதியோர் 60+', 'বয়স্ক ৬০+'],
  morning: ['Morning', 'सुबह', 'காலை', 'সকাল'],
  afternoon: ['Afternoon', 'दोपहर', 'மதியம்', 'দুপুর'],
  evening: ['Evening', 'शाम', 'மாலை', 'সন্ধ্যা'],
  night: ['Night', 'रात', 'இரவு', 'রাত'],
  important: ['Important', 'ज़रूरी', 'முக்கியம்', 'গুরুত্বপূর্ণ'],
  alternatives: ['Similar alternatives', 'मिलते-जुलते विकल्प', 'ஒத்த மாற்றுகள்', 'অনুরূপ বিকল্প'],
  pros: ['Pros', 'फ़ायदे', 'நன்மைகள்', 'সুবিধা'],
  cons: ['Cons', 'नुकसान', 'குறைகள்', 'অসুবিধা'],
  askAbout: ['Ask MediChat about', 'MediChat से पूछें:', 'MediChat-இடம் கேளுங்கள்:', 'MediChat-কে জিজ্ঞাসা করুন:'],
  tellMeAbout: ['Tell me about', 'मुझे बताइए:', 'எனக்குச் சொல்லுங்கள்:', 'আমাকে বলুন:'],
  foundN: ['{n} medicines found', '{n} दवाएँ मिलीं', '{n} மருந்துகள் கிடைத்தன', '{n}টি ওষুধ পাওয়া গেছে'],
  noResults: ['No results', 'कोई परिणाम नहीं', 'முடிவுகள் இல்லை', 'কোনো ফলাফল নেই'],
  tierRoutine: ['Everyday medicine', 'रोज़मर्रा की दवा', 'அன்றாட மருந்து', 'দৈনন্দিন ওষুধ'],
  tierCare: ['Use with care', 'सावधानी से उपयोग करें', 'கவனத்துடன் பயன்படுத்தவும்', 'সতর্কতার সাথে ব্যবহার করুন'],
  tierRx: ['Use only as prescribed', 'केवल डॉक्टर के बताए अनुसार', 'மருத்துவர் கூறியபடி மட்டுமே', 'শুধু চিকিৎসকের নির্দেশ অনুযায়ী'],
  remindMe: ['Remind me', 'मुझे याद दिलाएँ', 'எனக்கு நினைவூட்டு', 'আমাকে মনে করিয়ে দিন'],
  careTitle: ['Talk to a doctor', 'डॉक्टर से बात करें', 'மருத்துவரிடம் பேசுங்கள்', 'ডাক্তারের সাথে কথা বলুন'],
  careNote: ['These illustrative doctor profiles are not verified providers. Check credentials before seeking care; call 112 in an emergency.', 'ये डॉक्टर प्रोफ़ाइल केवल उदाहरण हैं, सत्यापित नहीं। इलाज लेने से पहले प्रमाण-पत्र जाँचें; आपातकाल में 112 पर कॉल करें।', 'இந்த மருத்துவர் சுயவிவரங்கள் விளக்கத்திற்காக மட்டுமே; சரிபார்க்கப்பட்டவை அல்ல. சிகிச்சைக்கு முன் சான்றுகளைச் சரிபார்க்கவும்; அவசரத்தில் 112-ஐ அழைக்கவும்.', 'এই চিকিৎসক প্রোফাইলগুলি উদাহরণমাত্র, যাচাইকৃত নয়। চিকিৎসা নেওয়ার আগে যোগ্যতা যাচাই করুন; জরুরি অবস্থায় ১১২ নম্বরে কল করুন।'],
  doctorSearch: ['Search doctors', 'डॉक्टर खोजें', 'மருத்துவரைத் தேடுங்கள்', 'চিকিৎসক খুঁজুন'],
  doctorSearchPlaceholder: ['Name, speciality, city or language', 'नाम, विशेषज्ञता, शहर या भाषा', 'பெயர், சிறப்பு, நகரம் அல்லது மொழி', 'নাম, বিশেষত্ব, শহর বা ভাষা'],
  specialityFilter: ['Speciality', 'विशेषज्ञता', 'சிறப்பு', 'বিশেষত্ব'],
  allSpecialities: ['All specialities', 'सभी विशेषज्ञताएँ', 'அனைத்து சிறப்புகளும்', 'সব বিশেষত্ব'],
  noDoctorsMatch: ['No doctors match those filters.', 'इन फ़िल्टरों से कोई डॉक्टर नहीं मिला।', 'இந்த வடிகட்டல்களுக்கு மருத்துவர் இல்லை.', 'এই ফিল্টারে কোনো চিকিৎসক নেই।'],
  doctorExperience: ['{n} years’ experience', '{n} साल का अनुभव', '{n} ஆண்டுகள் அனுபவம்', '{n} বছরের অভিজ্ঞতা'],
  consultationFee: ['Consultation fee', 'परामर्श शुल्क', 'ஆலோசனைக் கட்டணம்', 'পরামর্শ ফি'],
  noDoctors: ['No doctors are listed yet.', 'अभी कोई डॉक्टर सूचीबद्ध नहीं है।', 'இன்னும் மருத்துவர்கள் பட்டியலிடப்படவில்லை.', 'এখনও কোনো চিকিৎসকের তালিকা নেই।'],
  noDoctorsNote: ['A verified provider will appear here when added by your care team.', 'आपकी देखभाल टीम द्वारा सत्यापित डॉक्टर जोड़ने पर यहाँ दिखाई देंगे।', 'உங்கள் பராமரிப்பு குழு சரிபார்த்த மருத்துவரைச் சேர்த்ததும் இங்கே காணலாம்.', 'আপনার পরিচর্যা দল যাচাইকৃত চিকিৎসক যোগ করলে এখানে দেখা যাবে।'],
  book: ['Book', 'बुक करें', 'முன்பதிவு', 'বুক করুন'],
  myAppts: ['My appointments', 'मेरी अपॉइंटमेंट', 'என் சந்திப்புகள்', 'আমার অ্যাপয়েন্টমেন্ট'],
  videoCall: ['Video call', 'वीडियो कॉल', 'வீடியோ அழைப்பு', 'ভিডিও কল'],
  clinic: ['Clinic visit', 'क्लिनिक में', 'கிளினிக் வருகை', 'ক্লিনিক ভিজিট'],
  date: ['Date', 'तारीख़', 'தேதி', 'তারিখ'],
  reason: ['Reason (optional)', 'कारण (वैकल्पिक)', 'காரணம் (விருப்பம்)', 'কারণ (ঐচ্ছিক)'],
  confirm: ['Confirm booking', 'बुकिंग पक्की करें', 'முன்பதிவை உறுதி செய்', 'বুকিং নিশ্চিত করুন'],
  cancel: ['Cancel', 'रद्द करें', 'ரத்து செய்', 'বাতিল'],
  join: ['Join video call', 'वीडियो कॉल में जुड़ें', 'வீடியோ அழைப்பில் சேர்', 'ভিডিও কলে যোগ দিন'],
  pickSlot: ['Pick a time', 'समय चुनें', 'நேரத்தைத் தேர்ந்தெடுக்கவும்', 'সময় বেছে নিন'],
  loginToBook: ['Please log in to book an appointment.', 'अपॉइंटमेंट बुक करने के लिए लॉगिन करें।', 'முன்பதிவு செய்ய உள்நுழையவும்.', 'অ্যাপয়েন্টমেন্ট বুক করতে লগইন করুন।'],
  needServer: ['Doctor booking needs the MediGuide server (npm start).', 'डॉक्टर बुकिंग के लिए MediGuide सर्वर (npm start) चाहिए।', 'மருத்துவர் முன்பதிவுக்கு MediGuide சர்வர் (npm start) தேவை.', 'ডাক্তার বুকিংয়ের জন্য MediGuide সার্ভার (npm start) লাগবে।'],

  // Clinic Finder
  clinicTitle: ['Nearby Healthcare Finder', 'आस-पास के स्वास्थ्य केंद्र', 'அருகிலுள்ள சுகாதார மையங்கள்', 'আস-পাশের স্বাস্থ্যসেবা'],
  clinicDesc: ['Find clinics, hospitals, pharmacies, and emergency care near you. Uses OpenStreetMap data.', 'अपने पास के क्लिनिक, अस्पताल, फार्मेसी और आपातकालीन देखभाल खोजें। OpenStreetMap डेटा का उपयोग करता है।', 'உங்கள் அருகிலுள்ள கிளினிக்குகள், மருத்துவமனைகள், மருந்தகங்கள் மற்றும் அவசர சிகிச்சை கண்டுபிடிக்கவும். OpenStreetMap தரவு பயன்படுத்துகிறது.', 'আপনার কাছে ক্লিনিক, হাসপাতাল, ফার্মেসি এবং জরুরি চিকিৎসা খুঁজুন। OpenStreetMap ডেটা ব্যবহার করে।'],
  currentLocation: ['Current Location', 'वर्तमान स्थान', 'தற்போதைய இருப்பிடம்', 'বর্তমান অবস্থান'],
  findMyLocation: ['Find My Location', 'मेरा स्थान खोजें', 'என் இருப்பிடத்தை கண்டு', 'আমার অবস্থান খুঁজুন'],
  facilityType: ['Facility Type', 'सुविधा प्रकार', 'சுவিধை வகை', 'সুবিধার ধরন'],
  searchRadius: ['Search Radius', 'खोज त्रिज्या', 'தேடல் полуப்பகுதி', 'অনুসন্ধান ত্রিজ্যা'],
  searchNearby: ['Search Nearby', 'आस-पास खोजें', 'அருகில் தேடு', 'আস-পাশে খুঁজুন'],
  results: ['Results', 'परिणाम', 'முடிவுகள்', 'ফলাফল'],
  mapView: ['Map View', 'मानचित्र दृश्य', 'வரைபட காட்சி', 'মানচিত্র দৃश्य'],
  directions: ['Directions', 'दिशा-निर्देश', 'திசை-निর্দেশ', 'দিকনির্দেশনা'],
  clinicDisclaimer: ['This tool uses OpenStreetMap data and is for informational purposes only. Facility information may be outdated or incomplete. Always verify details independently. In an emergency, call 112 immediately.', 'यह उपकरण OpenStreetMap डेटा का उपयोग करता है और केवल सूचना के लिए है। सुविधा जानकारी पुरानी या अधूरी हो सकती है। कृपया विवरण स्वतंत्र रूप से सत्यापित करें। आपातकाल में तुरंत 112 पर कॉल करें।', 'இந்த கருவி OpenStreetMap தரவை பயன்படுத்துகிறது மற்றும் தகவல் நோக்கத்திற்காக மட்டுமே. சுவிதை தகவல் பழையது அல்லது अधூரமாக இருக்கலாம். விவரங்களை தனியாக சரிபார்க்கவும். அவசரத்தில் உடனே 112 ஐ அழைக்கவும்।', 'এই টুল OpenStreetMap ডেটা ব্যবহার করে এবং শুধুমাত্র তথ্যের জন্য। সুবিধার তথ্য পুরনো বা অসম্পূর্ণ হতে পারে। সর্বদা স্বতন্ত্রভাবে বিবরণ যাচাই করুন। জরুরি অবস্থায় অবিলম্বে ১১২ নম্বরে কল করুন।'],
  notSet: ['Not set', 'सेट नहीं', 'அமைக்கப்படவில்லை', 'সেট নেই'],
  clickToStart: ['Click "Find My Location" to start searching', '"मेरा स्थान खोजें" पर क्लिक करके खोज शुरू करें', '"என் இருப்பிடத்தை கண்டு" என்பதை கிளிக் செய்து தேடலைத் தொடங்கவும்', '"আমার অবস্থান খুঁজুন"-এ ক্লিক করে অনুসন্ধান শুরু করুন'],
  disclaimerLabel: ['Disclaimer:', 'अस्वीकरण:', 'மறுப்பு:', 'দাবিত্যাগ:'],

  // Medication Tracker
  trackerTitle: ['Medication Tracker', 'दवा ट्रैकर', 'மருந்து திரக்கி', 'ওষুধ ট্র্যাকার'],
  trackerDesc: ['Manage your medication schedules, log doses, and track adherence.', 'अपनी दवा अनुसूचियाँ प्रबंधित करें, खुराक लॉग करें, और अनुपालन ट्रैक करें।', 'உங்கள் மருந்து அட்டவணைகளை நிர்வகிக்கவும், மாத்திரைகளை பதிவு செய்யவும், மற்றும் பालனையை கண்காணிக்கவும்।', 'আপনার ওষুধের সময়সারনী পরিচালনা করুন, ডোজ লগ করুন এবং ಅನುসরণ ট্র্যাক করুন।'],
  addSchedule: ['Add Schedule', 'अनुसूची जोड़ें', 'அட்டவணை சேர்க்கவும்', 'সময়সারिणী যোগ করুন'],
  mySchedules: ['My Schedules', 'मेरी अनुसूचियाँ', 'என் அட்டவணைகள்', 'আমার সময়সারনીઓ'],
  medicineName: ['Medicine', 'दवा', 'மருந்து', 'ওষুধ'],
  dosage: ['Dosage', 'खुराक', 'அளவு', 'ডোজ'],
  timesLbl: ['Times', 'समय', 'நேரங்கள்', 'সময়'],
  daysLbl: ['Days', 'दिन', 'நாள்கள்', 'দিন'],
  startDate: ['Start Date', 'प्रारंभ तिथि', 'தொடக்க தேதி', 'শুরুর তারিখ'],
  endDate: ['End Date', 'समाप्ति तिथि', 'முடிவு தேதி', 'শেষ তারিখ'],
  notes: ['Notes', 'नोट्स', 'குறிப்புகள்', 'নোট'],
  saveSchedule: ['Save Schedule', 'अनुसूची सहेजें', 'அட்டவணை சேமிக்கவும்', 'সময়সারिणী সংরক্ষণ করুন'],
  cancel: ['Cancel', 'रद्द करें', 'ரத்து செய்', 'বাতিল'],
  scheduleDetails: ['Schedule Details', 'अनुसूची विवरण', 'அட்டவணை விவரங்கள்', 'সময়সারিণীর বিবরণ'],
  adherence: ['30-Day Adherence', '३०-दिन अनुपालन', '۳০-நாள் பாலనைத்திறன்', '৩০-দিন অনুসরণ'],
  recentLogs: ['Recent Logs', 'हाल के लॉग', 'சमீபத்திய பதிவுகள்', 'সাম্প্রতিক লগ'],
  logDose: ['Log Dose', 'खुराक लॉग करें', 'மாத்திரை பதிவு', 'ডোজ লগ করুন'],
  status: ['Status', 'स्थिति', 'நிலை', 'স্ট্যাটাস'],
  taken: ['Taken', 'लिया गया', 'எடுத்தது', 'নেওয়া হয়েছে'],
  skipped: ['Skipped', 'छोड़ा गया', 'விடப்பட்டது', 'বর্জন করা'],
  missed: ['Missed', 'छूट गया', 'விடுபட்டது', 'হারানো'],
  time: ['Time', 'समय', 'நேரம்', 'সময়'],

  remTitle: ['Medicine reminders', 'दवा रिमाइंडर', 'மருந்து நினைவூட்டல்கள்', 'ওষুধের রিমাইন্ডার'],
  addReminder: ['Add reminder', 'रिमाइंडर जोड़ें', 'நினைவூட்டல் சேர்', 'রিমাইন্ডার যোগ করুন'],
  doseLbl: ['Dose', 'खुराक', 'அளவু', 'ডোজ'],
  timesLbl: ['Times', 'समय', 'நேரங்கள்', 'সময়'],
  addTime: ['Add time', 'समय जोड़ें', 'நேரம் சேர்', 'সময় যোগ করুন'],
  daysLbl: ['For how many days', 'कितने दिनों के लिए', 'எத்தனை நாட்களுக்கு', 'কত দিনের জন্য'],
  saveReminder: ['Save reminder', 'रिमाइंडर सहेजें', 'நினைவூட்டலை சேமி', 'রিমাইন্ডার সংরক্ষণ'],
  speakDoseAlerts: ['Speak medicine reminders aloud', 'दवा रिमाइंडर बोलकर सुनाएँ', 'மருந்து நினைவூட்டல்களை குரலில் சொல்லவும்', 'ওষুধের রিমাইন্ডার পড়ে শোনান'],
  settingsAlertsTitle: ['Notifications & privacy', 'सूचनाएँ और गोपनीयता', 'அறிவிப்புகள் மற்றும் தனியுரிமை', 'বিজ্ঞপ্তি ও গোপনীয়তা'],
  speakDoseHelp: ['When enabled, reminders and schedules are spoken in your selected language while MediGuide is open.', 'चालू होने पर, MediGuide खुला रहने पर रिमाइंडर और शेड्यूल चुनी हुई भाषा में सुनाए जाएँगे।', 'இயக்கப்பட்டால், MediGuide திறந்திருக்கும் போது நினைவூட்டல்கள் தேர்ந்தெடுத்த மொழியில் ஒலிக்கும்.', 'চালু থাকলে MediGuide খোলা থাকা অবস্থায় রিমাইন্ডার ও সময়সূচি আপনার নির্বাচিত ভাষায় শোনানো হবে।'],
  previewVoice: ['Preview voice', 'आवाज़ सुनें', 'குரல் முன்னோட்டம்', 'কণ্ঠস্বর শুনুন'],
  voiceUnavailable: ['Speech is not available in this browser.', 'इस ब्राउज़र में आवाज़ उपलब्ध नहीं है।', 'இந்த உலாவியில் குரல் வசதி இல்லை.', 'এই ব্রাউজারে কণ্ঠস্বর সুবিধা নেই।'],
  scheduledDose: ['your scheduled dose', 'आपकी तय खुराक', 'உங்கள் திட்டமிட்ட மருந்தளவு', 'আপনার নির্ধারিত ডোজ'],
  doseSpeech: [
    'Hello! It’s time for {medicine}. Your scheduled dose is {dose}. Please follow your clinician’s instructions.',
    'नमस्ते! {medicine} लेने का समय हो गया है। आपकी तय खुराक {dose} है। कृपया अपने डॉक्टर के निर्देशों का पालन करें।',
    'வணக்கம்! {medicine} எடுத்துக்கொள்ளும் நேரம் இது. உங்கள் திட்டமிட்ட மருந்தளவு {dose}. மருத்துவரின் வழிமுறைகளைப் பின்பற்றவும்.',
    'হ্যালো! {medicine} খাওয়ার সময় হয়েছে। আপনার নির্ধারিত ডোজ {dose}। চিকিৎসকের নির্দেশ মেনে চলুন।',
  ],
  enableNotif: ['Allow notifications', 'सूचनाएँ चालू करें', 'அறிவிப்புகளை அனுமதி', 'নোটিফিকেশন চালু করুন'],
  remNote: ['Reminders ring while MediGuide is open in your browser.', 'रिमाइंडर तब बजते हैं जब MediGuide आपके ब्राउज़र में खुला हो।', 'MediGuide உங்கள் உலாவியில் திறந்திருக்கும்போது நினைவூட்டல்கள் ஒலிக்கும்.', 'MediGuide ব্রাউজারে খোলা থাকলে রিমাইন্ডার বাজবে।'],
  takeNow: ['Time to take', 'दवा लेने का समय:', 'மருந்து எடுக்கும் நேரம்:', 'ওষুধ খাওয়ার সময়:'],
  pause: ['Pause', 'रोकें', 'இடைநிறுத்து', 'থামান'],
  resume: ['Resume', 'फिर शुरू करें', 'தொடர்', 'চালু করুন'],
  remove: ['Delete', 'हटाएँ', 'நீக்கு', 'মুছুন'],
  abhaTitle: ['ABHA (Health Account)', 'ABHA (स्वास्थ्य खाता)', 'ABHA (சுகாதார கணக்கு)', 'ABHA (স্বাস্থ্য অ্যাকাউন্ট)'],
  language: ['Language', 'भाषा', 'மொழி', 'ভাষা'],
  sidebarTagline: ['Your care companion', 'आपका स्वास्थ्य साथी', 'உங்கள் நலத் துணை', 'আপনার স্বাস্থ্যসঙ্গী'],
  sidebarWorkspace: ['WORKSPACE', 'कार्यस्थल', 'பணியிடம்', 'কর্মক্ষেত্র'],
  navDashboard: ['Dashboard', 'डैशबोर्ड', 'முகப்பு பலகை', 'ড্যাশবোর্ড'],
  navMedicine: ['Medicine search', 'दवा खोजें', 'மருந்தைத் தேடுங்கள்', 'ওষুধ খুঁজুন'],
  navAssistant: ['AI assistant', 'AI सहायक', 'AI உதவியாளர்', 'AI সহায়ক'],
  navSafety: ['Safety review', 'सुरक्षा जाँच', 'பாதுகாப்பு ஆய்வு', 'নিরাপত্তা পর্যালোচনা'],
  navInteractions: ['Interactions', 'दवा परस्पर क्रिया', 'மருந்து இடைவினைகள்', 'ওষুধের পারস্পরিক ক্রিয়া'],
  navPrescription: ['Prescription analysis', 'पर्चे का विश्लेषण', 'மருந்துச்சீட்டு ஆய்வு', 'প্রেসক্রিপশন বিশ্লেষণ'],
  navEmergency: ['Health profile', 'स्वास्थ्य प्रोफ़ाइल', 'சுகாதார சுயவிவரம்', 'স্বাস্থ্য প্রোফাইল'],
  navAdministration: ['ADMINISTRATION', 'प्रशासन', 'நிர்வாகம்', 'প্রশাসন'],
  navAdr: ['ADR reports', 'प्रतिकूल प्रतिक्रिया रिपोर्ट', 'மருந்து எதிர்வினை அறிக்கைகள்', 'প্রতিকূল প্রতিক্রিয়া রিপোর্ট'],
  navAnalytics: ['Analytics', 'विश्लेषिकी', 'பகுப்பாய்வு', 'বিশ্লেষণ'],
  navAdmin: ['Admin dashboard', 'एडमिन डैशबोर्ड', 'நிர்வாக முகப்பு', 'অ্যাডমিন ড্যাশবোর্ড'],
  sidebarPrivacy: ['Your health information stays private', 'आपकी स्वास्थ्य जानकारी निजी रहती है', 'உங்கள் சுகாதாரத் தகவல் தனிப்பட்டது', 'আপনার স্বাস্থ্যতথ্য ব্যক্তিগত থাকে'],
  navNotifications: ['Notifications', 'सूचनाएँ', 'அறிவிப்புகள்', 'বিজ্ঞপ্তি'],
  navDarkMode: ['Dark mode', 'डार्क मोड', 'இருண்ட பயன்முறை', 'ডার্ক মোড'],
  switchToLight: ['Switch to light mode', 'लाइट मोड पर जाएँ', 'ஒளி பயன்முறைக்கு மாறவும்', 'লাইট মোডে যান'],
  switchToDark: ['Switch to dark mode', 'डार्क मोड पर जाएँ', 'இருண்ட பயன்முறைக்கு மாறவும்', 'ডার্ক মোডে যান'],
  openNavigation: ['Open navigation menu', 'नेविगेशन मेनू खोलें', 'வழிசெலுத்தல் மெனுவைத் திறக்கவும்', 'নেভিগেশন মেনু খুলুন'],
  closeNavigation: ['Close navigation menu', 'नेविगेशन मेनू बंद करें', 'வழிசெலுத்தல் மெனுவை மூடவும்', 'নেভিগেশন মেনু বন্ধ করুন'],
};

const KN = {
  elderly: 'ಹಿರಿಯರ ಮೋಡ್', about: 'ನಮ್ಮ ಬಗ್ಗೆ', settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು', admin: 'ನಿರ್ವಹಣೆ', login: 'ಲಾಗಿನ್',
  voiceMode: 'ಧ್ವನಿ ಮೋಡ್', install: 'ಆ್ಯಪ್ ಸ್ಥಾಪಿಸಿ', tabMedicine: 'ಔಷಧಿ', tabScanner: 'ಚಿತ್ರ ಸ್ಕ್ಯಾನರ್',
  tabRx: 'ಔಷಧ ಚೀಟಿ', tabCare: 'ವೈದ್ಯರು', tabReminders: 'ಜ್ಞಾಪನೆಗಳು', tabClinic: 'ಹತ್ತಿರದ ಚಿಕಿತ್ಸಾ ಕೇಂದ್ರಗಳು', tabTracker: 'ಔಷಧಿ ಟ್ರ್ಯಾಕರ್',
  bannerLead: 'ವೈದ್ಯಕೀಯ ಸೂಚನೆ:', bannerBody: 'MediGuide AI ಮಾಹಿತಿ ನೀಡಲು ಮಾತ್ರ. ಇದು ವೈದ್ಯರ ಔಷಧ ಚೀಟಿಗೆ ಪರ್ಯಾಯವಲ್ಲ. ಉತ್ಪನ್ನದ ಅನುಮೋದನೆ ಮತ್ತು ನಿಯಂತ್ರಕ ಸ್ಥಿತಿಯನ್ನು ಪ್ರಸ್ತುತ ಪ್ಯಾಕ್ ಹಾಗೂ ಅಧಿಕೃತ ಮೂಲಗಳಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.',
  medInfo: 'ಔಷಧಿ ಮಾಹಿತಿ', searchPlaceholder: 'ಹೆಸರು, ಕಂಪನಿ, ವರ್ಗ ಅಥವಾ ಲಕ್ಷಣದಿಂದ ಹುಡುಕಿ…', searchBtn: 'ಹುಡುಕಿ', filter: 'ಫಿಲ್ಟರ್:',
  allCategories: 'ಎಲ್ಲ ವರ್ಗಗಳು', manufacturers: 'ತಯಾರಕರು', buyOnline: 'ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಖರೀದಿಸಿ (ಪರಿಶೀಲಿಸಿದ ಔಷಧಾಲಯಗಳು)',
  chatPlaceholder: 'ಪ್ರಮಾಣ, ಅಡ್ಡಪರಿಣಾಮಗಳು ಅಥವಾ ಔಷಧಿ ಪರಸ್ಪರ ಕ್ರಿಯೆಗಳ ಬಗ್ಗೆ ಕೇಳಿ…', qSide: 'ಅಡ್ಡಪರಿಣಾಮಗಳು', qDose: 'ಪ್ರಮಾಣ', qInter: 'ಪರಸ್ಪರ ಕ್ರಿಯೆಗಳು',
  qPreg: 'ಗರ್ಭಾವಸ್ಥೆ', qElder: 'ಹಿರಿಯರ ಔಷಧಿ ಪ್ರಮಾಣ', welcomeTitle: 'ನಮಸ್ಕಾರ! ನಾನು MediChat.',
  welcome1: 'ಔಷಧಿಯ ಬಳಕೆ, ಪ್ರಮಾಣ, ಅಡ್ಡಪರಿಣಾಮಗಳು ಮತ್ತು ಪರಸ್ಪರ ಕ್ರಿಯೆಗಳ ಬಗ್ಗೆ ಕೇಳಿ.',
  welcome2: 'ಮಾತ್ರೆಯ ಪಟ್ಟಿ ಅಥವಾ ಪೆಟ್ಟಿಗೆಯ ಫೋಟೋವನ್ನು (ಅಥವಾ ಧ್ವನಿ/ವೀಡಿಯೊ ಕ್ಲಿಪ್) ಸೇರಿಸಿ; ಅದನ್ನು ವಿವರಿಸುತ್ತೇನೆ.',
  welcome3: 'ನಾನು ಮಾಹಿತಿ ಮಾತ್ರ ನೀಡುತ್ತೇನೆ. ಔಷಧಿ ಸೂಚಿಸಲು ಅಥವಾ ಪ್ರಮಾಣ ಬದಲಾಯಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
  disclaimer: 'ಇದು ಮಾಹಿತಿಗಾಗಿ ಮಾತ್ರ. ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.', aiReady: 'AI ಸಿದ್ಧವಾಗಿದೆ', aiNotSet: 'AI ಹೊಂದಿಸಲಾಗಿಲ್ಲ', listen: 'ಕೇಳಿ',
  cdsco: 'CDSCO ಅನುಮೋದಿತ', rxBadge: 'ವೈದ್ಯರ ಚೀಟಿ (Rx)', otc: 'ವೈದ್ಯರ ಚೀಟಿ ಇಲ್ಲದೆ', manufacturer: 'ತಯಾರಕರು', strength: 'ಸಾಮರ್ಥ್ಯ',
  category: 'ವರ್ಗ', ageGroup: 'ವಯೋವರ್ಗ', commonlyUsed: 'ಸಾಮಾನ್ಯ ಬಳಕೆ', howToTake: 'ತೆಗೆದುಕೊಳ್ಳುವ ವಿಧಾನ', perDose: 'ಪ್ರತಿ ಪ್ರಮಾಣಕ್ಕೆ',
  child: 'ಮಗು', adult: 'ವಯಸ್ಕರು', senior: 'ಹಿರಿಯರು 60+', morning: 'ಬೆಳಿಗ್ಗೆ', afternoon: 'ಮಧ್ಯಾಹ್ನ', evening: 'ಸಂಜೆ', night: 'ರಾತ್ರಿ',
  important: 'ಮುಖ್ಯ', alternatives: 'ಹೋಲುವ ಪರ್ಯಾಯಗಳು', pros: 'ಅನುಕೂಲಗಳು', cons: 'ಅನಾನುಕೂಲಗಳು', askAbout: 'MediChat ಅನ್ನು ಕೇಳಿ:',
  tellMeAbout: 'ಇದರ ಬಗ್ಗೆ ತಿಳಿಸಿ:', foundN: '{n} ಔಷಧಿಗಳು ಕಂಡುಬಂದಿವೆ', noResults: 'ಯಾವುದೇ ಫಲಿತಾಂಶಗಳಿಲ್ಲ',
  tierRoutine: 'ದೈನಂದಿನ ಔಷಧಿ', tierCare: 'ಎಚ್ಚರಿಕೆಯಿಂದ ಬಳಸಿ', tierRx: 'ವೈದ್ಯರು ಸೂಚಿಸಿದಂತೆ ಮಾತ್ರ ಬಳಸಿ', remindMe: 'ನನಗೆ ನೆನಪಿಸಿ',
  careTitle: 'ವೈದ್ಯರೊಂದಿಗೆ ಮಾತನಾಡಿ', careNote: 'ಈ ವೈದ್ಯರ ಪ್ರೊಫೈಲ್‌ಗಳು ಉದಾಹರಣೆಗಾಗಿ ಮಾತ್ರ; ಪರಿಶೀಲಿತ ವೈದ್ಯರದ್ದಲ್ಲ. ಚಿಕಿತ್ಸೆ ಪಡೆಯುವ ಮೊದಲು ಅರ್ಹತೆಯನ್ನು ಪರಿಶೀಲಿಸಿ. ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಲ್ಲಿ 112ಕ್ಕೆ ಕರೆ ಮಾಡಿ.',
  doctorSearch: 'ವೈದ್ಯರನ್ನು ಹುಡುಕಿ', doctorSearchPlaceholder: 'ಹೆಸರು, ತಜ್ಞತೆ, ನಗರ ಅಥವಾ ಭಾಷೆ', specialityFilter: 'ತಜ್ಞತೆ',
  allSpecialities: 'ಎಲ್ಲ ತಜ್ಞತೆಗಳು', noDoctorsMatch: 'ಈ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ವೈದ್ಯರು ಕಂಡುಬಂದಿಲ್ಲ.',
  doctorExperience: '{n} ವರ್ಷಗಳ ಅನುಭವ', consultationFee: 'ಸಮಾಲೋಚನೆ ಶುಲ್ಕ',
  noDoctors: 'ಇನ್ನೂ ವೈದ್ಯರ ಪಟ್ಟಿ ಇಲ್ಲ.', noDoctorsNote: 'ನಿಮ್ಮ ಆರೈಕೆ ತಂಡವು ಪರಿಶೀಲಿಸಿದ ವೈದ್ಯರನ್ನು ಸೇರಿಸಿದಾಗ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತಾರೆ.',
  book: 'ಬುಕ್ ಮಾಡಿ', myAppts: 'ನನ್ನ ಭೇಟಿಗಳು', videoCall: 'ವೀಡಿಯೊ ಕರೆ', clinic: 'ಕ್ಲಿನಿಕ್ ಭೇಟಿ', date: 'ದಿನಾಂಕ', reason: 'ಕಾರಣ (ಐಚ್ಛಿಕ)',
  confirm: 'ಬುಕಿಂಗ್ ಖಚಿತಪಡಿಸಿ', cancel: 'ರದ್ದುಮಾಡಿ', join: 'ವೀಡಿಯೊ ಕರೆಗೆ ಸೇರಿ', pickSlot: 'ಸಮಯ ಆಯ್ಕೆಮಾಡಿ',
  loginToBook: 'ಭೇಟಿ ಬುಕ್ ಮಾಡಲು ಲಾಗಿನ್ ಮಾಡಿ.', needServer: 'ವೈದ್ಯರ ಬುಕಿಂಗ್‌ಗೆ MediGuide ಸರ್ವರ್ ಅಗತ್ಯವಿದೆ.',
  clinicTitle: 'ಹತ್ತಿರದ ಆರೋಗ್ಯ ಸೇವೆಗಳನ್ನು ಹುಡುಕಿ',
  clinicDesc: 'ನಿಮ್ಮ ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್, ಆಸ್ಪತ್ರೆ, ಔಷಧಾಲಯ ಮತ್ತು ತುರ್ತು ಆರೈಕೆಯನ್ನು ಹುಡುಕಿ. OpenStreetMap ಡೇಟಾ ಬಳಸುತ್ತದೆ.',
  currentLocation: 'ಪ್ರಸ್ತುತ ಸ್ಥಳ', findMyLocation: 'ನನ್ನ ಸ್ಥಳವನ್ನು ಹುಡುಕಿ', facilityType: 'ಸೌಲಭ್ಯದ ಪ್ರಕಾರ', searchRadius: 'ಹುಡುಕಾಟದ ವ್ಯಾಪ್ತಿ',
  searchNearby: 'ಹತ್ತಿರ ಹುಡುಕಿ', results: 'ಫಲಿತಾಂಶಗಳು', mapView: 'ನಕ್ಷೆ ನೋಟ', directions: 'ದಿಕ್ಕುಗಳು',
  clinicDisclaimer: 'ಈ ಸಾಧನವು OpenStreetMap ಡೇಟಾವನ್ನು ಬಳಸುತ್ತದೆ ಮತ್ತು ಮಾಹಿತಿಗಾಗಿ ಮಾತ್ರ. ಸ್ಥಳದ ಮಾಹಿತಿ ಹಳೆಯದಾಗಿರಬಹುದು ಅಥವಾ ಅಪೂರ್ಣವಾಗಿರಬಹುದು. ವಿವರಗಳನ್ನು ಸ್ವತಂತ್ರವಾಗಿ ಪರಿಶೀಲಿಸಿ. ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಲ್ಲಿ ತಕ್ಷಣ 112ಕ್ಕೆ ಕರೆ ಮಾಡಿ.',
  notSet: 'ಹೊಂದಿಸಿಲ್ಲ', clickToStart: 'ಹುಡುಕಾಟ ಪ್ರಾರಂಭಿಸಲು “ನನ್ನ ಸ್ಥಳವನ್ನು ಹುಡುಕಿ” ಆಯ್ಕೆಮಾಡಿ', disclaimerLabel: 'ಸೂಚನೆ:',
  trackerTitle: 'ಔಷಧಿ ಟ್ರ್ಯಾಕರ್', trackerDesc: 'ಔಷಧಿ ವೇಳಾಪಟ್ಟಿಗಳನ್ನು ನಿರ್ವಹಿಸಿ, ಪ್ರಮಾಣಗಳನ್ನು ದಾಖಲಿಸಿ ಮತ್ತು ನಿಯಮಿತ ಬಳಕೆಯನ್ನು ಗಮನಿಸಿ.',
  addSchedule: 'ವೇಳಾಪಟ್ಟಿ ಸೇರಿಸಿ', mySchedules: 'ನನ್ನ ವೇಳಾಪಟ್ಟಿಗಳು', medicineName: 'ಔಷಧಿ', dosage: 'ಪ್ರಮಾಣ', timesLbl: 'ಸಮಯಗಳು',
  daysLbl: 'ದಿನಗಳು', startDate: 'ಆರಂಭದ ದಿನಾಂಕ', endDate: 'ಅಂತ್ಯದ ದಿನಾಂಕ', notes: 'ಟಿಪ್ಪಣಿಗಳು', saveSchedule: 'ವೇಳಾಪಟ್ಟಿ ಉಳಿಸಿ',
  scheduleDetails: 'ವೇಳಾಪಟ್ಟಿ ವಿವರಗಳು', adherence: '30 ದಿನಗಳ ನಿಯಮಿತ ಬಳಕೆ', recentLogs: 'ಇತ್ತೀಚಿನ ದಾಖಲೆಗಳು', logDose: 'ಪ್ರಮಾಣ ದಾಖಲಿಸಿ',
  status: 'ಸ್ಥಿತಿ', taken: 'ತೆಗೆದುಕೊಂಡಿದೆ', skipped: 'ಬಿಟ್ಟಿದೆ', missed: 'ತಪ್ಪಿಹೋಗಿದೆ', time: 'ಸಮಯ',
  remTitle: 'ಔಷಧಿ ಜ್ಞಾಪನೆಗಳು', addReminder: 'ಜ್ಞಾಪನೆ ಸೇರಿಸಿ', doseLbl: 'ಪ್ರಮಾಣ', addTime: 'ಸಮಯ ಸೇರಿಸಿ',
  saveReminder: 'ಜ್ಞಾಪನೆ ಉಳಿಸಿ', enableNotif: 'ಅಧಿಸೂಚನೆಗಳಿಗೆ ಅನುಮತಿ ನೀಡಿ', remNote: 'MediGuide ನಿಮ್ಮ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ತೆರೆದಿರುವಾಗ ಜ್ಞಾಪನೆಗಳು ಮೊಳಗುತ್ತವೆ.',
  speakDoseAlerts: 'ಔಷಧಿ ಜ್ಞಾಪನೆಗಳನ್ನು ಧ್ವನಿಯಲ್ಲಿ ಹೇಳಿ', speakDoseHelp: 'ಇದನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿದರೆ, MediGuide ತೆರೆದಿರುವಾಗ ಜ್ಞಾಪನೆಗಳು ಮತ್ತು ವೇಳಾಪಟ್ಟಿಗಳು ನೀವು ಆಯ್ಕೆ ಮಾಡಿದ ಭಾಷೆಯಲ್ಲಿ ಕೇಳಿಸುತ್ತವೆ.',
  settingsAlertsTitle: 'ಅಧಿಸೂಚನೆಗಳು ಮತ್ತು ಗೌಪ್ಯತೆ',
  previewVoice: 'ಧ್ವನಿ ಮಾದರಿ ಕೇಳಿ', voiceUnavailable: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ.', scheduledDose: 'ನಿಮ್ಮ ನಿಗದಿತ ಪ್ರಮಾಣ',
  doseSpeech: 'ನಮಸ್ಕಾರ! {medicine} ತೆಗೆದುಕೊಳ್ಳುವ ಸಮಯವಾಗಿದೆ. ನಿಮ್ಮ ನಿಗದಿತ ಪ್ರಮಾಣ {dose}. ದಯವಿಟ್ಟು ವೈದ್ಯರ ಸೂಚನೆಗಳನ್ನು ಅನುಸರಿಸಿ.',
  takeNow: 'ಔಷಧಿ ತೆಗೆದುಕೊಳ್ಳುವ ಸಮಯ', pause: 'ವಿರಾಮಗೊಳಿಸಿ', resume: 'ಮುಂದುವರಿಸಿ', remove: 'ಅಳಿಸಿ',
  abhaTitle: 'ABHA (ಆರೋಗ್ಯ ಖಾತೆ)', language: 'ಭಾಷೆ',
  sidebarTagline: 'ನಿಮ್ಮ ಆರೋಗ್ಯದ ಸಂಗಾತಿ', sidebarWorkspace: 'ಕಾರ್ಯಸ್ಥಳ', navDashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
  navMedicine: 'ಔಷಧಿ ಹುಡುಕಾಟ', navAssistant: 'AI ಸಹಾಯಕ', navSafety: 'ಸುರಕ್ಷತಾ ಪರಿಶೀಲನೆ',
  navInteractions: 'ಔಷಧಿಗಳ ಪರಸ್ಪರ ಕ್ರಿಯೆಗಳು', navPrescription: 'ಔಷಧ ಚೀಟಿ ವಿಶ್ಲೇಷಣೆ', navEmergency: 'ಆರೋಗ್ಯ ಪ್ರೊಫೈಲ್',
  navAdministration: 'ನಿರ್ವಹಣೆ', navAdr: 'ಪ್ರತಿಕೂಲ ಔಷಧ ಪ್ರತಿಕ್ರಿಯೆ ವರದಿಗಳು', navAnalytics: 'ವಿಶ್ಲೇಷಣೆ', navAdmin: 'ನಿರ್ವಹಣಾ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
  sidebarPrivacy: 'ನಿಮ್ಮ ಆರೋಗ್ಯ ಮಾಹಿತಿ ಖಾಸಗಿಯಾಗಿರುತ್ತದೆ', navNotifications: 'ಅಧಿಸೂಚನೆಗಳು', navDarkMode: 'ಡಾರ್ಕ್ ಮೋಡ್',
  switchToLight: 'ಲೈಟ್ ಮೋಡ್‌ಗೆ ಬದಲಿಸಿ', switchToDark: 'ಡಾರ್ಕ್ ಮೋಡ್‌ಗೆ ಬದಲಿಸಿ', openNavigation: 'ನ್ಯಾವಿಗೇಶನ್ ಮೆನು ತೆರೆಯಿರಿ', closeNavigation: 'ನ್ಯಾವಿಗೇಶನ್ ಮೆನು ಮುಚ್ಚಿ',
};

let lang = 'en';
const subs = new Set();
export const currentLang = () => lang;
export const onLangChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };

export function t(key, vars = {}) {
  const e = D[key];
  const s = lang === 'kn' ? (KN[key] || e?.[0] || key) : e ? (e[ORDER.indexOf(lang)] || e[0]) : key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

export function applyI18n(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', t(el.dataset.i18nTitle)); });
}

export function setLang(code, { persist = true } = {}) {
  if (!LANGS[code]) return;
  lang = code;
  if (persist) store.set(KEYS.lang, code);
  const sel = document.getElementById('langSelect');
  if (sel) sel.value = code;
  applyI18n();
  subs.forEach((fn) => fn(code));
}

export function initI18n() {
  const sel = document.getElementById('langSelect');
  if (sel) {
    sel.innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}">${v.native}</option>`).join('');
    sel.addEventListener('change', () => setLang(sel.value));
  }
  const saved = store.get(KEYS.lang, null);
  const guess = (navigator.language || 'en').slice(0, 2);
  setLang(LANGS[saved] ? saved : LANGS[guess] ? guess : 'en', { persist: false });
}

export const missingKeys = () => Object.entries(D).filter(([key, values]) => values.length !== 4 || values.some((x) => !x) || !KN[key]).map(([k]) => k);
