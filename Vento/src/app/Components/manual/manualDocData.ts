/**
 * Manual del analista en formato documento: guías paso a paso hechas en Scribe
 * y preguntas frecuentes. Se muestra en "Manual de uso" → "Analista · documento".
 *
 * Para publicar una guía basta con pegar su enlace de Scribe en `url`.
 * Mientras `url` esté vacío, la guía aparece como "Próximamente".
 */

export type DocGuide = {
    title: string;
    desc: string;
    url: string;
};

export type Faq = { q: string; a: string };

export const ANALISTA_DOC_GUIDES: DocGuide[] = [
    {
        title: "Acceder a Vento",
        desc: "Iniciar sesión, recuperar la contraseña y cerrar sesión.",
        url: "",
    },
    {
        title: "Conocer la plataforma",
        desc: "El menú lateral, las fases del análisis y las herramientas del mapa.",
        url: "",
    },
    {
        title: "Seleccionar el área de estudio",
        desc: "Buscar un municipio, autoselección, selección por hexágonos y por coordenadas.",
        url: "",
    },
    {
        title: "Definir las características del proyecto",
        desc: "Tierra o mar, capacidad nominal y tipo de turbina.",
        url: "",
    },
    {
        title: "Configurar variables y dimensiones",
        desc: "Variables informativas, variables del modelo y pesos por dimensión.",
        url: "",
    },
    {
        title: "Ver las variables en el mapa",
        desc: "Capas por variable, leyenda y lectura de los hexágonos.",
        url: "",
    },
    {
        title: "Generar, leer y descargar el informe",
        desc: "Puntaje de idoneidad, configuración del informe y descarga en PDF.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/How_to_Generate_and_Download_a_Project_Suitability_Report__glXS_EWwTFqID4tc1MZNhg",
    },
    {
        title: "Guardar un análisis y volver a abrirlo",
        desc: "Guardar en histórico, buscar, abrir y eliminar informes.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/How_to_Save_and_Download_Historical_Reports_on_Proyecto_Vento__AaUpqQsBRx2XHqAZlSNAeQ",
    },
];

export const ANALISTA_FAQ: Faq[] = [
    {
        q: "No puedo entrar o la página no carga en el computador de mi empresa.",
        a: "Algunas redes corporativas bloquean la plataforma. Prueba desde otra red o desde el celular. Si sigue sin cargar, escribe a Soporte.",
    },
    {
        q: "Olvidé mi contraseña.",
        a: "En la pantalla de inicio de sesión usa el enlace para recuperar la contraseña (ver guía 1).",
    },
    {
        q: "¿Por qué no puedo seleccionar algunos hexágonos morados?",
        a: "Son zonas excluidas por restricciones legales o ambientales. Pasa el cursor por encima para ver la razón.",
    },
    {
        q: "¿Puedo combinar tierra y mar en un mismo proyecto?",
        a: "No. Un proyecto es en tierra o en mar, según los hexágonos que selecciones.",
    },
    {
        q: "Activé variables informativas y el puntaje no cambió.",
        a: "Es normal: las variables informativas no suman al puntaje. Se agregan al informe y algunas se pueden ver en el mapa.",
    },
    {
        q: "¿Qué significa el porcentaje de idoneidad?",
        a: "Es un valor de 0 a 100 % que resume qué tan favorable es el área según el modelo. Se clasifica en cinco niveles, de Muy poco favorable a Muy favorable.",
    },
    {
        q: "¿El puntaje social reemplaza la consulta con las comunidades?",
        a: "No. Es un insumo de etapa temprana y no reemplaza los procesos de participación ni la consulta previa.",
    },
    {
        q: "El PDF tarda mucho.",
        a: "En áreas grandes la generación puede tardar varios minutos. Espera sin cerrar la pestaña.",
    },
    {
        q: "Cerré la pestaña, ¿perdí mi análisis?",
        a: "No. Vento guarda tu avance automáticamente. Para conservar varios análisis, usa Guardar en histórico.",
    },
    {
        q: "¿Cuántos informes puedo guardar?",
        a: "Hasta 100 por usuario. Elimina los antiguos desde el histórico.",
    },
    {
        q: "¿A quién pido ayuda?",
        a: "Usa la opción Soporte del menú lateral, que abre un correo al equipo de soporte.",
    },
];
