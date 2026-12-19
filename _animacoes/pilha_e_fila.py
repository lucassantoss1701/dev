"""Animações do artigo "Pilha e fila", feitas com Manim (https://www.manim.community).

Cada cena é um passo a passo clicável, feito com Manim Slides (https://manim-slides.eertmans.be).
Para gerar (precisa de: pip install manim manim-slides):

    manim render -qh _animacoes/pilha_e_fila.py ParentesesValidos FilaCircular
    manim-slides convert ParentesesValidos assets/slides/pilha-e-fila/parenteses-validos.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
    manim-slides convert FilaCircular assets/slides/pilha-e-fila/fila-circular.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
"""
from manim import *
from manim_slides import Slide

config.background_color = WHITE

AZUL = "#2b59c3"
AZUL_CLARO = "#dbe4f7"
TINTA = "#1f2430"
CINZA = "#8a93a6"
AMARELO = "#e0a400"
AMARELO_CLARO = "#fff1c7"
LARANJA = "#c2410c"
VERDE = "#2f855a"
VERDE_CLARO = "#d7f0e0"
FONTE = "DejaVu Sans"
FONTE_CODIGO = "DejaVu Sans Mono"


def texto(s, tamanho=28, cor=TINTA, **kw):
    return Text(s, font=FONTE, font_size=tamanho, color=cor, **kw)


def caixa(conteudo, largura=1.0, altura=1.0, vazia=False, mono=False, tam=34):
    q = Rectangle(width=largura, height=altura, stroke_color=CINZA if vazia else AZUL, stroke_width=4,
                  fill_color=WHITE if vazia else AZUL_CLARO, fill_opacity=1)
    if vazia:
        q = DashedVMobject(q, num_dashes=20)
    if conteudo == "":
        return VGroup(q, VMobject())
    t = Text(str(conteudo), font=FONTE_CODIGO if mono else FONTE, font_size=tam, color=TINTA, weight=BOLD).move_to(q)
    return VGroup(q, t)


def ponteiro(nome, cor, tam=24):
    s = Arrow(DOWN * 0.1, UP * 0.6, buff=0, color=cor, stroke_width=6, max_tip_length_to_length_ratio=0.35)
    rot = texto(nome, tam, cor, weight=BOLD).next_to(s, DOWN, buff=0.08)
    return VGroup(s, rot)


class ParentesesValidos(Slide):
    def construct(self):
        s = "([]{})"
        pares = {")": "(", "]": "[", "}": "{"}

        titulo = texto("Validar parênteses com uma pilha", 34, weight=BOLD).to_edge(UP, buff=0.5)
        self.play(Write(titulo), run_time=0.8)

        chars = VGroup(*[caixa(c, 1.05, 1.05, mono=True, tam=42) for c in s]).arrange(RIGHT, buff=0.12)
        chars.move_to(LEFT * 2.4 + UP * 1.2)
        idx = VGroup(*[texto(f"[{i}]", 20, AZUL).next_to(c, UP, buff=0.12) for i, c in enumerate(chars)])

        # pilha à direita: um "copo" aberto em cima
        base_y = -2.3
        cx = 4.4
        larg, alt = 1.6, 0.85
        copo = VGroup(Line([cx - larg / 2 - 0.12, base_y + 3.4, 0], [cx - larg / 2 - 0.12, base_y - 0.1, 0]),
                      Line([cx - larg / 2 - 0.12, base_y - 0.1, 0], [cx + larg / 2 + 0.12, base_y - 0.1, 0]),
                      Line([cx + larg / 2 + 0.12, base_y - 0.1, 0], [cx + larg / 2 + 0.12, base_y + 3.4, 0])).set_color(TINTA).set_stroke(width=4)
        rot_pilha = texto("pilha", 24, CINZA).next_to(copo, DOWN, buff=0.15)

        legenda = texto("Cada caractere que abre vai para a pilha. Cada um que fecha confere o topo.", 23).to_edge(DOWN, buff=0.45)

        def troca(t):
            return Transform(legenda, texto(t, 23).to_edge(DOWN, buff=0.45))

        self.play(LaggedStart(*[FadeIn(c, shift=UP * 0.2) for c in chars], lag_ratio=0.08), FadeIn(idx),
                  Create(copo), FadeIn(rot_pilha), FadeIn(legenda))
        self.next_slide()

        ptr = ponteiro("i", AMARELO).next_to(chars[0], DOWN, buff=0.15)
        self.play(FadeIn(ptr, shift=UP * 0.2), run_time=0.4)

        pilha = []  # lista de (char, mobject)
        for i, c in enumerate(s):
            self.play(ptr.animate.next_to(chars[i], DOWN, buff=0.15),
                      chars[i][0].animate.set_fill(AMARELO_CLARO, 1).set_stroke(AMARELO), run_time=0.5)
            if c not in pares:
                self.play(troca(f"'{c}' abre: empilha"), run_time=0.5)
                item = caixa(c, larg, alt, mono=True, tam=38)
                item.move_to(chars[i])
                destino = [cx, base_y + alt / 2 + len(pilha) * (alt + 0.06), 0]
                self.play(item.animate.move_to(destino), run_time=0.8)
                pilha.append((c, item))
                self.play(chars[i][0].animate.set_fill(AZUL_CLARO, 1).set_stroke(AZUL), run_time=0.3)
            else:
                topo_c, topo_m = pilha[-1]
                self.play(troca(f"'{c}' fecha: o topo é '{topo_c}', que combina com ele. Desempilha"),
                          topo_m[0].animate.set_fill(VERDE_CLARO, 1).set_stroke(VERDE),
                          chars[i][0].animate.set_fill(VERDE_CLARO, 1).set_stroke(VERDE), run_time=0.7)
                self.next_slide()
                self.play(topo_m.animate.shift(UP * 1.2).set_opacity(0), run_time=0.7)
                self.remove(topo_m)
                pilha.pop()
                self.play(chars[i][0].animate.set_fill(AZUL_CLARO, 1).set_stroke(AZUL), run_time=0.3)
            self.next_slide()

        self.play(FadeOut(ptr), troca("Acabou a string com a pilha vazia: todos os pares fecharam. É válida!"),
                  *[c[0].animate.set_fill(VERDE_CLARO, 1).set_stroke(VERDE) for c in chars], run_time=0.8)
        self.wait(0.5)


class FilaCircular(Slide):
    def construct(self):
        cap = 5
        titulo = texto("Fila circular com capacidade 5", 34, weight=BOLD).to_edge(UP, buff=0.5)
        self.play(Write(titulo), run_time=0.8)

        celulas = VGroup(*[caixa("", 1.75, 1.35, vazia=True) for _ in range(cap)]).arrange(RIGHT, buff=0.14).move_to(UP * 0.5)
        idx = VGroup(*[texto(f"[{i}]", 24, AZUL).next_to(c, UP, buff=0.15) for i, c in enumerate(celulas)])
        status = texto("frente = 0   tamanho = 0", 26, LARANJA, weight=BOLD).to_corner(UR, buff=0.6).shift(DOWN * 0.8)
        legenda = texto("Um array fixo de 5 posições, mais dois números: frente e tamanho.", 23).to_edge(DOWN, buff=0.45)

        def troca(t):
            return Transform(legenda, texto(t, 23).to_edge(DOWN, buff=0.45))

        def troca_status(frente, tamanho):
            return Transform(status, texto(f"frente = {frente}   tamanho = {tamanho}", 26, LARANJA, weight=BOLD)
                             .to_corner(UR, buff=0.6).shift(DOWN * 0.8))

        p_frente = ponteiro("frente", LARANJA, tam=26).next_to(celulas[0], DOWN, buff=0.15)
        self.play(FadeIn(celulas), FadeIn(idx), FadeIn(status), FadeIn(legenda), FadeIn(p_frente))
        self.next_slide()

        itens = [None] * cap
        frente, tamanho = 0, 0
        ops = [("+", 10), ("+", 20), ("+", 30), ("-", None), ("-", None), ("+", 40), ("+", 50), ("+", 60)]
        for op, v in ops:
            if op == "+":
                fim = (frente + tamanho) % cap
                conta = f"fim = (frente + tamanho) % 5 = ({frente} + {tamanho}) % 5 = {fim}"
                self.play(troca(f"Enfileirar {v}:  {conta}"), celulas[fim][0].animate.set_stroke(AMARELO), run_time=0.7)
                if fim < (frente + tamanho):
                    self.next_slide()
                    self.play(troca(f"Passou do [4]: o resto da divisão faz o índice voltar para o [{fim}]"), run_time=0.6)
                novo = caixa(v, 1.75, 1.35, tam=40)
                novo[0].set_fill(AZUL, 0.45)
                novo.move_to(celulas[fim]).shift(UP * 1.4)
                self.play(FadeIn(novo, shift=DOWN * 0.3), run_time=0.4)
                self.play(novo.animate.move_to(celulas[fim]), run_time=0.6)
                itens[fim] = novo
                tamanho += 1
                self.play(troca_status(frente, tamanho), novo[0].animate.set_fill(AZUL_CLARO, 1),
                          celulas[fim][0].animate.set_stroke(CINZA), run_time=0.4)
            else:
                m = itens[frente]
                valor = m[1].text
                self.play(troca(f"Desenfileirar: sai o item da frente, o {valor}, e a frente anda uma casa"),
                          m[0].animate.set_stroke(LARANJA), run_time=0.7)
                self.play(m.animate.shift(DOWN * 1.6).set_opacity(0), run_time=0.7)
                self.remove(m)
                itens[frente] = None
                frente = (frente + 1) % cap
                tamanho -= 1
                self.play(p_frente.animate.next_to(celulas[frente], DOWN, buff=0.15), troca_status(frente, tamanho), run_time=0.6)
            self.next_slide()

        self.play(troca("A fila é 30, 40, 50, 60, nessa ordem, e nenhum item foi deslocado."), run_time=0.7)
        self.wait(0.5)
