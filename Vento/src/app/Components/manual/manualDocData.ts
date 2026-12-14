/**
 * Manuales en formato documento: guías paso a paso hechas en Scribe.
 * - Analista: 8 guías + preguntas frecuentes ("Analista · documento").
 * - Administración: 10 guías, solo para admins ("Administración · documento").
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
        title: "Crear una cuenta",
        desc: "Registrarse en Vento por primera vez.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/Crear_una_cuenta_en_Vento__T9R8rTMkRjmQ4EJPhBH_7A",
    },
    {
        title: "Acceder a Vento",
        desc: "Iniciar sesión, cerrar sesión y recuperar la contraseña.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/Iniciar_sesion_cerrar_sesion_y_recuperar_contrasena_en_Vento__CwDVZ4o4TQCHdYdWxgp9Dw",
    },
    {
        title: "Conocer la plataforma",
        desc: "El menú lateral, las fases del análisis y las herramientas del mapa.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/Conocer_la_plataforma_de_Vento__dCuVC1GtTvGbybQGYlxb5g",
    },
    {
        title: "Seleccionar el área de estudio",
        desc: "Buscar un municipio, autoselección, selección por hexágonos y por coordenadas.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/Seleccionar_el_area_del_proyecto__O9WdInTqR3aeva0ZpHVm0w",
    },
    {
        title: "Definir las características del proyecto",
        desc: "Tierra o mar, capacidad nominal y tipo de turbina.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/Definir_las_caracteristicas_del_proyecto__xbfEWHV5RSe_KwQNU9YHzw",
    },
    {
        title: "Configurar variables y dimensiones",
        desc: "Variables informativas, variables del modelo y pesos por dimensión.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/Configurar_variables_y_dimensiones__eptZRBlKRparsS7MpJ9Rrg",
    },
    {
        title: "Ver las variables en el mapa",
        desc: "Capas por variable, leyenda y lectura de los hexágonos.",
        url: "https://scribehow.com/o/7PDpgVkOTJGdP2TuVTf7Mg/viewer/Ver_variables_en_el_mapa__uxTbZNfySAOTvxWBkQshuw",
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
        a: "En la pantalla de inicio de sesión usa el enlace para recuperar la contraseña (ver la guía "Acceder a Vento").",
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

export const ADMIN_DOC_GUIDES: DocGuide[] = [
    {
        title: "Usuarios y roles",
        desc: "Buscar, crear, editar, desactivar y eliminar cuentas; asignar roles.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_usuarios_y_roles__HLnO45rGTTez8nBuUZtTew",
    },
    {
        title: "Variables y datasets",
        desc: "Variables del modelo e informativas, su detalle y el código de la máster.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_variables_y_datasets__Oggcy5a1RqmWJmdE38AyuQ",
    },
    {
        title: "Calibración",
        desc: "Clases de idoneidad, umbral e intervalos de las capas y del modelo.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_calibracion__AwDGAe9HRxyqvGDdUW3R0A",
    },
    {
        title: "Metadatos",
        desc: "Plantilla CSV, análisis y carga de metadatos de las variables.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_metadatos__PYAMZWHmRr6HHn-4PByp0Q",
    },
    {
        title: "Normativa regulatoria",
        desc: "Crear y editar las normas del marco regulatorio.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_normativa_regulatoria__gYTy511kQJeQ3HRUIG_Uww",
    },
    {
        title: "Escenarios económicos",
        desc: "Crear y editar escenarios y su horizonte.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_escenarios_economicos__MFveD-mMSBSzPQ6KYC_bGA",
    },
    {
        title: "Aerogeneradores",
        desc: "Crear y editar equipos: potencia, rotor, buje y elegibilidad.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_aerogeneradores__R4ArX-TsQJyXwZgvA5HRZA",
    },
    {
        title: "Resumen del cálculo e informe",
        desc: "Fórmula descriptiva, aviso legal e incentivos del informe.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_resumen_del_calculo_e_informe__mJgaEJojQDSEr94dmsyPPA",
    },
    {
        title: "Columnas consumidas",
        desc: "Buscar columnas y revisar su clasificación.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_columnas_consumidas__GIM9kbTjQ4KSxl_Dl8lMKA",
    },
    {
        title: "Subir máster",
        desc: "Cargar, revisar, guardar y cancelar una actualización de la máster.",
        url: "https://scribehow.com/o/XjMSP3P_RDCSZbRA1NyHAA/viewer/VENTO__Administracion_subir_master__nZ51HG8KQJGLD64wegBpng",
    },
];
