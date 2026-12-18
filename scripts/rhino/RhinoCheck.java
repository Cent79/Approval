// Compila lo script di index.html con Rhino come fa 3DDashboard. Uso: java RhinoCheck <file.js> <versione, 0 = predefinita>
import org.mozilla.javascript.*;
import java.nio.file.*;
public class RhinoCheck {
  public static void main(String[] a) throws Exception {
    String src = new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8");
    CompilerEnvirons env = new CompilerEnvirons();
    env.setLanguageVersion(Integer.parseInt(a[1]));
    final int[] n = {0};
    final StringBuilder sb = new StringBuilder();
    ErrorReporter r = new ErrorReporter() {
      public void warning(String m, String s, int l, String ls, int o) {}
      public void error(String m, String s, int l, String ls, int o) { if (n[0]++ < 6) sb.append(l + ": " + m + " | " + (ls==null?"":ls.trim()) + "\n"); }
      public EvaluatorException runtimeError(String m, String s, int l, String ls, int o) { return new EvaluatorException(m, s, l, ls, o); }
    };
    env.setErrorReporter(r);
    try { new Parser(env, r).parse(src, "w", 1); } catch (Exception e) { sb.append("EXC " + e.getMessage() + "\n"); }
    System.out.println("errors=" + n[0]); System.out.print(sb);
  }
}
