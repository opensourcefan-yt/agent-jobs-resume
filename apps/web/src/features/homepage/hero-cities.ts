/**
 * Decorative hero cities for every supported locale.
 * The locale region declares the country or region used. Plain English falls back to en-US.
 * Plain Portuguese falls back to pt-BR and plain Chinese to zh-CN, matching supported locale order.
 */
export const heroCityLists = {
	"af-ZA": ["Kaapstad", "Pretoria", "Johannesburg", "Durban", "Gqeberha"], // South Africa
	"am-ET": ["አዲስ አበባ", "መቀሌ", "ጎንደር", "ሀዋሳ", "ባሕር ዳር"], // Ethiopia
	"ar-SA": ["الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام"], // Saudi Arabia
	"az-AZ": ["Bakı", "Gəncə", "Sumqayıt", "Mingəçevir", "Lənkəran"], // Azerbaijan
	"bg-BG": ["София", "Пловдив", "Варна", "Бургас", "Русе"], // Bulgaria
	"bn-BD": ["ঢাকা", "চট্টগ্রাম", "খুলনা", "রাজশাহী", "সিলেট"], // Bangladesh
	"ca-ES": ["Barcelona", "València", "Girona", "Tarragona", "Lleida"], // Spain, Catalan-speaking areas
	"cs-CZ": ["Praha", "Brno", "Ostrava", "Plzeň", "Olomouc"], // Czechia
	"da-DK": ["København", "Aarhus", "Odense", "Aalborg", "Esbjerg"], // Denmark
	"de-DE": ["Berlin", "Hamburg", "München", "Köln", "Frankfurt am Main"], // Germany
	"el-GR": ["Αθήνα", "Θεσσαλονίκη", "Πάτρα", "Ηράκλειο", "Λάρισα"], // Greece
	"en-US": ["New York", "Los Angeles", "Chicago", "Houston", "Phoenix"], // United States
	"en-GB": ["London", "Manchester", "Birmingham", "Leeds", "Glasgow"], // United Kingdom
	"es-ES": ["Madrid", "Barcelona", "Valencia", "Sevilla", "Zaragoza"], // Spain
	"fa-IR": ["تهران", "مشهد", "اصفهان", "شیراز", "تبریز"], // Iran
	"fi-FI": ["Helsinki", "Espoo", "Tampere", "Vantaa", "Oulu"], // Finland
	"fr-FR": ["Paris", "Marseille", "Lyon", "Toulouse", "Nice"], // France
	"he-IL": ["ירושלים", "תל אביב", "חיפה", "ראשון לציון", "פתח תקווה"], // Israel
	"hi-IN": ["दिल्ली", "मुंबई", "बेंगलुरु", "हैदराबाद", "चेन्नई"], // India
	"hu-HU": ["Budapest", "Debrecen", "Szeged", "Miskolc", "Pécs"], // Hungary
	"hy-AM": ["Երևան", "Գյումրի", "Վանաձոր", "Վաղարշապատ", "Աբովյան"], // Armenia
	"id-ID": ["Jakarta", "Surabaya", "Bandung", "Medan", "Semarang"], // Indonesia
	"it-IT": ["Genova", "Milano", "Roma", "Torino", "Napoli", "Bologna", "Firenze", "Venezia"], // Italy
	"ja-JP": ["東京", "横浜", "大阪", "名古屋", "福岡"], // Japan
	"km-KH": ["ភ្នំពេញ", "សៀមរាប", "បាត់ដំបង", "ព្រះសីហនុ", "កំពង់ចាម"], // Cambodia
	"kn-IN": ["ಬೆಂಗಳೂರು", "ಮೈಸೂರು", "ಹುಬ್ಬಳ್ಳಿ", "ಮಂಗಳೂರು", "ಬೆಳಗಾವಿ"], // India, Karnataka
	"ko-KR": ["서울", "부산", "인천", "대구", "대전"], // South Korea
	"lt-LT": ["Vilnius", "Kaunas", "Klaipėda", "Šiauliai", "Panevėžys"], // Lithuania
	"lv-LV": ["Rīga", "Daugavpils", "Liepāja", "Jelgava", "Jūrmala"], // Latvia
	"ml-IN": ["കൊച്ചി", "തിരുവനന്തപുരം", "കോഴിക്കോട്", "തൃശ്ശൂർ", "കണ്ണൂർ"], // India, Kerala
	"mr-IN": ["मुंबई", "पुणे", "नागपूर", "ठाणे", "नाशिक"], // India, Maharashtra
	"ms-MY": ["Kuala Lumpur", "George Town", "Ipoh", "Shah Alam", "Johor Bahru"], // Malaysia
	"ne-NP": ["काठमाडौं", "पोखरा", "ललितपुर", "भरतपुर", "विराटनगर"], // Nepal
	"nl-NL": ["Amsterdam", "Rotterdam", "Den Haag", "Utrecht", "Eindhoven"], // Netherlands
	"no-NO": ["Oslo", "Bergen", "Trondheim", "Stavanger", "Tromsø"], // Norway
	"or-IN": ["ଭୁବନେଶ୍ୱର", "କଟକ", "ରାଉରକେଲା", "ବ୍ରହ୍ମପୁର", "ସମ୍ବଲପୁର"], // India, Odisha
	"pl-PL": ["Warszawa", "Kraków", "Łódź", "Wrocław", "Poznań"], // Poland
	"pt-BR": ["São Paulo", "Rio de Janeiro", "Brasília", "Salvador", "Fortaleza"], // Brazil
	"pt-PT": ["Lisboa", "Porto", "Braga", "Coimbra", "Faro"], // Portugal
	"ro-RO": ["București", "Cluj-Napoca", "Timișoara", "Iași", "Constanța", "Galați"], // Romania
	"ru-RU": ["Москва", "Санкт-Петербург", "Новосибирск", "Екатеринбург", "Казань"], // Russia
	"sk-SK": ["Bratislava", "Košice", "Prešov", "Žilina", "Nitra"], // Slovakia
	"sl-SI": ["Ljubljana", "Maribor", "Celje", "Kranj", "Velenje"], // Slovenia
	"sq-AL": ["Tiranë", "Durrës", "Vlorë", "Shkodër", "Elbasan"], // Albania
	"sr-SP": ["Београд", "Нови Сад", "Ниш", "Крагујевац", "Суботица"], // Serbia, declared for sr-SP
	"sv-SE": ["Stockholm", "Göteborg", "Malmö", "Uppsala", "Västerås"], // Sweden
	"ta-IN": ["சென்னை", "கோயம்புத்தூர்", "மதுரை", "திருச்சி", "சேலம்"], // India, Tamil Nadu
	"te-IN": ["హైదరాబాద్", "విశాఖపట్నం", "విజయవాడ", "గుంటూరు", "వరంగల్"], // India, Telugu-speaking states
	"th-TH": ["กรุงเทพมหานคร", "เชียงใหม่", "ขอนแก่น", "นครราชสีมา", "หาดใหญ่"], // Thailand
	"tr-TR": ["İstanbul", "Ankara", "İzmir", "Bursa", "Antalya"], // Türkiye
	"uk-UA": ["Київ", "Харків", "Одеса", "Дніпро", "Львів"], // Ukraine
	"uz-UZ": ["Toshkent", "Samarqand", "Buxoro", "Namangan", "Andijon"], // Uzbekistan
	"vi-VN": ["Hà Nội", "Thành phố Hồ Chí Minh", "Đà Nẵng", "Hải Phòng", "Cần Thơ"], // Vietnam
	"zh-CN": ["北京", "上海", "广州", "深圳", "成都"], // China, Simplified Chinese
	"zh-TW": ["臺北", "高雄", "臺中", "臺南", "桃園"], // Taiwan, Traditional Chinese
} as const;

export type HeroCityLocale = keyof typeof heroCityLists;

const languageFallbacks: Record<string, HeroCityLocale> = {
	af: "af-ZA",
	am: "am-ET",
	ar: "ar-SA",
	az: "az-AZ",
	bg: "bg-BG",
	bn: "bn-BD",
	ca: "ca-ES",
	cs: "cs-CZ",
	da: "da-DK",
	de: "de-DE",
	el: "el-GR",
	en: "en-US",
	es: "es-ES",
	fa: "fa-IR",
	fi: "fi-FI",
	fr: "fr-FR",
	he: "he-IL",
	hi: "hi-IN",
	hu: "hu-HU",
	hy: "hy-AM",
	id: "id-ID",
	it: "it-IT",
	ja: "ja-JP",
	km: "km-KH",
	kn: "kn-IN",
	ko: "ko-KR",
	lt: "lt-LT",
	lv: "lv-LV",
	ml: "ml-IN",
	mr: "mr-IN",
	ms: "ms-MY",
	ne: "ne-NP",
	nl: "nl-NL",
	no: "no-NO",
	or: "or-IN",
	pl: "pl-PL",
	pt: "pt-BR",
	ro: "ro-RO",
	ru: "ru-RU",
	sk: "sk-SK",
	sl: "sl-SI",
	sq: "sq-AL",
	sr: "sr-SP",
	sv: "sv-SE",
	ta: "ta-IN",
	te: "te-IN",
	th: "th-TH",
	tr: "tr-TR",
	uk: "uk-UA",
	uz: "uz-UZ",
	vi: "vi-VN",
	zh: "zh-CN",
};

export function getHeroCities(locale: string | undefined): readonly string[] {
	if (!locale) return heroCityLists["en-US"];
	const normalized = locale.trim().replaceAll("_", "-");
	const exact = Object.keys(heroCityLists).find((key) => key.toLowerCase() === normalized.toLowerCase());
	if (exact) return heroCityLists[exact as HeroCityLocale];
	const language = normalized.split("-")[0]?.toLowerCase();
	const fallbackLocale = language ? languageFallbacks[language] : undefined;
	// Never fall back to a translated fragment city: every supported language has its own country list above.
	return fallbackLocale ? heroCityLists[fallbackLocale] : heroCityLists["en-US"];
}
